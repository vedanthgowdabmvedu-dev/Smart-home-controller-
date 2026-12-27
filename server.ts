import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { getApp, getApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import type { AutomationRule, ChatMessage, Device, Room, RoomType } from './src/types.ts';
import {
  computeDeviceWatts,
  computeEnergyProjection,
  generateEnergyRecommendations,
  round1,
  round2,
  validateDeviceCommand,
} from './src/utils/smartHomeLogic.ts';
import { runHomeAIChat } from './server/ai.ts';
import {
  ROOM_DEFAULT_IMAGES,
  type StoredUser,
  applyDeviceStateUpdate,
  createStore,
  enrichRoomsWithCounts,
  getOrCreateDemoUser,
  hashPassword,
  pushActivity,
  pushNotification,
  runSimulationTick,
  seedHomeForUser,
  signSessionToken,
  uid,
  verifyPassword,
  verifySessionToken,
} from './server/store.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase config safely without requiring JSON import attributes
let firebaseProjectId = '';
let firebaseAuthDomain = '';
let firebaseAdminReady = false;
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
      projectId?: string;
      authDomain?: string;
    };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
      firebaseAuthDomain = raw.authDomain || '';
      const adminApp =
        getApps().length > 0
          ? getApp()
          : initializeAdminApp({ projectId: firebaseProjectId });
      // Ensure auth module binds cleanly to the projectId-only app
      getAdminAuth(adminApp);
      firebaseAdminReady = true;
    }
  }
} catch (err) {
  console.error('Firebase Admin initialization skipped:', err instanceof Error ? err.message : err);
}

const store = createStore();
getOrCreateDemoUser(store);

// Connected SSE streams per home
const sseClients = new Map<string, Set<Response>>();

function broadcastHomeEvent(homeId: string, event: string, data: unknown): void {
  const clients = sseClients.get(homeId);
  if (!clients || clients.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

// Background simulation loop (10s interval)
const simTimer = setInterval(() => {
  runSimulationTick(store, broadcastHomeEvent);
}, 10_000);
simTimer.unref();

// Simple sliding-window rate limiter per IP
const rateBuckets = new Map<string, number[]>();
function rateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'local';
  const now = Date.now();
  const windowMs = 60_000;
  const maxReqs = 240;
  const hits = (rateBuckets.get(ip) ?? []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxReqs) {
    res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    return;
  }
  hits.push(now);
  rateBuckets.set(ip, hits);
  next();
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    avatarUrl: u.avatarUrl,
    language: u.language,
    theme: u.theme,
    notificationsEnabled: u.notificationsEnabled,
    emailVerified: u.emailVerified,
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const verified = verifySessionToken(token, store);
  if (!verified) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const user = store.users.get(verified.userId);
  if (!user || user.homeId !== verified.homeId) {
    res.status(401).json({ error: 'Session is no longer valid.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(200),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const roomCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  roomType: z
    .enum(['living_room', 'bedroom', 'kitchen', 'bathroom', 'study_room', 'custom'])
    .default('custom'),
});

const roomUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  roomType: z
    .enum(['living_room', 'bedroom', 'kitchen', 'bathroom', 'study_room', 'custom'])
    .optional(),
});

const deviceCreateSchema = z.object({
  roomId: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  deviceType: z.enum(['light', 'fan', 'ac', 'smart_plug']),
  isSimulated: z.boolean().default(true),
  mqttTopic: z.string().trim().max(200).optional().default(''),
  ratedWatts: z.number().finite().min(0).max(5000).optional(),
});

const automationCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(240).optional(),
  enabled: z.boolean().default(true),
  triggerType: z.enum(['schedule', 'sensor', 'away_mode']),
  triggerConfig: z.object({
    time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    sensorType: z
      .enum(['temperature', 'humidity', 'motion', 'air_quality', 'door_window'])
      .optional(),
    operator: z.enum(['==', '>=', '<=']).optional(),
    value: z.number().finite().optional(),
    away: z.boolean().optional(),
  }),
  actionConfig: z.object({
    deviceId: z.string().min(1),
    command: z.object({
      isOn: z.boolean().optional(),
      brightness: z.number().min(0).max(100).optional(),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      speed: z.number().int().min(1).max(5).optional(),
      temperature: z.number().min(16).max(32).optional(),
      mode: z.enum(['cool', 'eco', 'dry', 'fan', 'auto']).optional(),
    }),
  }),
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', rateLimit);

  // Public system status
  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const mqttConfigured = Boolean(process.env.MQTT_BROKER_URL);
    res.json({
      status: 'ok',
      simulationMode: true,
      geminiConfigured,
      mqttConfigured,
      firebaseConfigured: firebaseAdminReady,
      firebaseProjectId,
      firebaseAuthDomain,
    });
  });

  // Auth routes
  app.post('/api/auth/register', (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    if (store.usersByEmail.has(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const userId = uid('usr');
    const home = seedHomeForUser(store, {
      id: userId,
      fullName: parsed.data.fullName,
      email,
      role: 'owner',
    });
    const newUser: StoredUser = {
      id: userId,
      email,
      fullName: parsed.data.fullName,
      avatarUrl: '',
      language: 'en',
      theme: 'dark',
      notificationsEnabled: true,
      emailVerified: false,
      passwordHash: hashPassword(parsed.data.password),
      homeId: home.id,
      role: 'owner',
      isDemo: false,
    };
    store.users.set(userId, newUser);
    store.usersByEmail.set(email, userId);

    const token = signSessionToken(userId, home.id);
    res.status(201).json({
      token,
      user: sanitizeUser(newUser),
      home,
      members: store.members.get(home.id) ?? [],
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const userId = store.usersByEmail.get(email);
    const user = userId ? store.users.get(userId) : undefined;
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }
    const home = store.homes.get(user.homeId)!;
    const token = signSessionToken(user.id, home.id);
    res.json({
      token,
      user: sanitizeUser(user),
      home,
      members: store.members.get(home.id) ?? [],
    });
  });

  app.post('/api/auth/firebase', async (req, res) => {
    if (!firebaseAdminReady) {
      res.status(503).json({
        error: 'Firebase Authentication verifier is not configured on the server.',
        code: 'server/firebase-unconfigured',
      });
      return;
    }

    const parsed = z
      .object({
        idToken: z.string().min(20).max(8192),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Missing or invalid Firebase ID token.',
        code: 'server/invalid-token-payload',
      });
      return;
    }

    try {
      const adminAuth = getAdminAuth(getApp());
      const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);

      const email = (decoded.email || '').trim().toLowerCase();
      if (!email) {
        res.status(403).json({
          error: 'Google account did not provide an email address.',
          code: 'auth/missing-email',
        });
        return;
      }

      if (decoded.email_verified !== true) {
        res.status(403).json({
          error: 'Please verify your Google email address before signing in.',
          code: 'auth/email-not-verified',
        });
        return;
      }

      const displayName =
        (typeof decoded.name === 'string' && decoded.name.trim().slice(0, 100)) ||
        email.split('@')[0] ||
        'Resident';
      const photoUrl =
        typeof decoded.picture === 'string' && decoded.picture.startsWith('https://')
          ? decoded.picture.slice(0, 500)
          : '';

      const existingId = store.usersByEmail.get(email);
      let user = existingId ? store.users.get(existingId) : undefined;
      let home = user ? store.homes.get(user.homeId) : undefined;

      if (!user || !home) {
        const userId = uid('usr');
        home = seedHomeForUser(store, {
          id: userId,
          fullName: displayName,
          email,
          role: 'owner',
        });
        user = {
          id: userId,
          email,
          fullName: displayName,
          avatarUrl: photoUrl,
          language: 'en',
          theme: 'dark',
          notificationsEnabled: true,
          emailVerified: true,
          passwordHash: null,
          homeId: home.id,
          role: 'owner',
          isDemo: false,
        };
        store.users.set(userId, user);
        store.usersByEmail.set(email, userId);
      } else {
        user.emailVerified = true;
        if (!user.avatarUrl && photoUrl) user.avatarUrl = photoUrl;
        if (!user.fullName && displayName) user.fullName = displayName;
      }

      const token = signSessionToken(user.id, home.id);
      res.json({
        token,
        user: sanitizeUser(user),
        home,
        members: store.members.get(home.id) ?? [],
        authProvider: decoded.firebase?.sign_in_provider || 'google.com',
      });
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : 'auth/invalid-id-token';
      const msg = err instanceof Error ? err.message : 'Firebase ID token verification failed.';
      console.error('Firebase ID token verification failed:', code, msg);
      res.status(401).json({
        error: `Google token verification failed (${code}). Please sign in again.`,
        code,
      });
    }
  });

  app.post('/api/auth/demo', (_req, res) => {
    const demoUser = getOrCreateDemoUser(store);
    const home = store.homes.get(demoUser.homeId)!;
    const token = signSessionToken(demoUser.id, home.id);
    res.json({
      token,
      user: sanitizeUser(demoUser),
      home,
      members: store.members.get(home.id) ?? [],
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken) store.revokedTokens.add(req.authToken);
    res.json({ status: 'signed_out' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const home = store.homes.get(user.homeId)!;
    res.json({
      user: sanitizeUser(user),
      home,
      members: store.members.get(home.id) ?? [],
    });
  });

  app.post('/api/auth/sse-ticket', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const ticket = crypto.randomBytes(24).toString('base64url');
    store.sseTickets.set(ticket, {
      homeId: user.homeId,
      userId: user.id,
      expiresAt: Date.now() + 60_000,
    });
    res.json({ ticket });
  });

  // Real-time Server-Sent Events stream using one-time ticket
  app.get('/api/stream', (req, res) => {
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    const record = store.sseTickets.get(ticket);
    if (!record || Date.now() > record.expiresAt) {
      res.status(401).json({ error: 'Invalid or expired stream ticket.' });
      return;
    }
    store.sseTickets.delete(ticket);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ homeId: record.homeId })}\n\n`);

    const set = sseClients.get(record.homeId) ?? new Set<Response>();
    set.add(res);
    sseClients.set(record.homeId, set);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      set.delete(res);
    });
  });

  // Profile & home management
  app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100).optional(),
      language: z.enum(['en', 'hi', 'es']).optional(),
      theme: z.enum(['dark', 'light']).optional(),
      notificationsEnabled: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update.' });
      return;
    }
    Object.assign(user, parsed.data);
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/auth/home', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'owner' && user.role !== 'admin') {
      res.status(403).json({ error: 'Only owners or admins can modify home settings.' });
      return;
    }
    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      address: z.string().trim().max(200).optional(),
      awayMode: z.boolean().optional(),
      electricityRatePerKwh: z.number().finite().positive().max(20).optional(),
      currency: z.string().trim().min(1).max(4).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid home settings.' });
      return;
    }
    const home = store.homes.get(user.homeId)!;
    const prevAway = home.awayMode;
    Object.assign(home, parsed.data);

    if (parsed.data.awayMode !== undefined && parsed.data.awayMode !== prevAway) {
      pushActivity(
        store,
        home.id,
        user.fullName,
        home.awayMode ? 'Switched to Away Mode' : 'Switched to At Home Mode',
        home.awayMode
          ? 'Away-mode energy rules are now eligible to run'
          : 'Presence restored to residence',
        true
      );
      broadcastHomeEvent(home.id, 'home_updated', { home });
    }
    res.json({ home });
  });

  app.post('/api/auth/home/members', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'owner' && user.role !== 'admin') {
      res.status(403).json({ error: 'Only owners or admins can manage family members.' });
      return;
    }
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(200),
      role: z.enum(['admin', 'member', 'guest']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid name, email, and role.' });
      return;
    }
    const list = store.members.get(user.homeId) ?? [];
    const existing = list.find((m) => m.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (existing) {
      existing.fullName = parsed.data.fullName;
      existing.role = parsed.data.role;
    } else {
      list.push({
        id: uid('mem'),
        fullName: parsed.data.fullName,
        email: parsed.data.email.toLowerCase(),
        role: parsed.data.role,
        addedAt: new Date().toISOString(),
      });
    }
    store.members.set(user.homeId, list);
    pushActivity(
      store,
      user.homeId,
      user.fullName,
      `Updated family access for ${parsed.data.fullName}`,
      `Role assigned: ${parsed.data.role}`,
      true
    );
    res.status(201).json({ members: list });
  });

  // Dashboard
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const home = store.homes.get(user.homeId)!;
    const rooms = enrichRoomsWithCounts(store, home.id);
    const devices = store.devices.get(home.id) ?? [];
    const automations = (store.automations.get(home.id) ?? []).filter((r) => r.enabled);
    const activities = (store.activities.get(home.id) ?? []).slice(0, 8);
    const unreadNotifications = (store.notifications.get(home.id) ?? []).filter(
      (n) => !n.isRead
    ).length;
    const energyReadings = (store.energyReadings.get(home.id) ?? []).slice(-12);

    const avgTemperature = rooms.length
      ? round1(rooms.reduce((s, r) => s + r.temperature, 0) / rooms.length)
      : 23.0;
    const avgHumidity = rooms.length
      ? Math.round(rooms.reduce((s, r) => s + r.humidity, 0) / rooms.length)
      : 48;
    const projection = computeEnergyProjection(devices, home.electricityRatePerKwh);

    res.json({
      simulationMode: devices.some((d) => d.isSimulated),
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      mqttConfigured: Boolean(process.env.MQTT_BROKER_URL),
      home,
      user: sanitizeUser(user),
      stats: {
        connectedDevices: devices.length,
        activeDevices: devices.filter((d) => d.isOn).length,
        offlineDevices: devices.filter((d) => !d.isOnline).length,
        avgTemperature,
        avgHumidity,
        liveWatts: projection.liveWatts,
        estimatedDailyKwh: projection.dailyKwh,
        unreadNotifications,
      },
      rooms,
      quickDevices: devices.slice(0, 6),
      energySeries: energyReadings.map((e) => ({
        time: e.label,
        watts: e.watts,
        isSimulated: e.isSimulated,
      })),
      recentActivities: activities,
      activeAutomations: automations,
      aiRecommendations: generateEnergyRecommendations(devices, home.awayMode),
    });
  });

  // Rooms CRUD
  app.get('/api/rooms', requireAuth, (req: AuthedRequest, res) => {
    res.json(enrichRoomsWithCounts(store, req.authUser!.homeId));
  });

  app.post('/api/rooms', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'guest') {
      res.status(403).json({ error: 'Guests cannot create rooms.' });
      return;
    }
    const parsed = roomCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid room details.' });
      return;
    }
    const room: Room = {
      id: uid('room'),
      homeId: user.homeId,
      name: parsed.data.name,
      roomType: parsed.data.roomType,
      temperature: 23.2,
      humidity: 47,
      imageUrl: ROOM_DEFAULT_IMAGES[parsed.data.roomType as RoomType],
      devicesCount: 0,
      activeDevicesCount: 0,
    };
    const rooms = store.rooms.get(user.homeId) ?? [];
    rooms.push(room);
    store.rooms.set(user.homeId, rooms);
    pushActivity(store, user.homeId, user.fullName, `Created room ${room.name}`, room.roomType, true);
    broadcastHomeEvent(user.homeId, 'rooms_updated', { rooms });
    res.status(201).json(room);
  });

  app.put('/api/rooms/:roomId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'guest') {
      res.status(403).json({ error: 'Guests cannot edit rooms.' });
      return;
    }
    const parsed = roomUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room update.' });
      return;
    }
    const rooms = store.rooms.get(user.homeId) ?? [];
    const room = rooms.find((r) => r.id === req.params.roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (parsed.data.name) room.name = parsed.data.name;
    if (parsed.data.roomType) {
      room.roomType = parsed.data.roomType;
      room.imageUrl = ROOM_DEFAULT_IMAGES[parsed.data.roomType];
    }
    // Keep roomName synced on devices and sensors
    const devices = store.devices.get(user.homeId) ?? [];
    for (const d of devices) {
      if (d.roomId === room.id) d.roomName = room.name;
    }
    const sensors = store.sensors.get(user.homeId) ?? [];
    for (const s of sensors) {
      if (s.roomId === room.id) s.roomName = room.name;
    }
    broadcastHomeEvent(user.homeId, 'rooms_updated', { room });
    res.json(enrichRoomsWithCounts(store, user.homeId).find((r) => r.id === room.id));
  });

  app.delete('/api/rooms/:roomId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'owner' && user.role !== 'admin') {
      res.status(403).json({ error: 'Only owners or admins can delete rooms.' });
      return;
    }
    const rooms = store.rooms.get(user.homeId) ?? [];
    const idx = rooms.findIndex((r) => r.id === req.params.roomId);
    if (idx === -1) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const [removed] = rooms.splice(idx, 1);
    store.devices.set(
      user.homeId,
      (store.devices.get(user.homeId) ?? []).filter((d) => d.roomId !== removed.id)
    );
    store.sensors.set(
      user.homeId,
      (store.sensors.get(user.homeId) ?? []).filter((s) => s.roomId !== removed.id)
    );
    pushActivity(store, user.homeId, user.fullName, `Deleted room ${removed.name}`, 'Removed associated devices', true);
    broadcastHomeEvent(user.homeId, 'rooms_updated', { deletedId: removed.id });
    res.json({ status: 'deleted', roomId: removed.id });
  });

  // Devices CRUD + Command Execution
  app.get('/api/devices', requireAuth, (req: AuthedRequest, res) => {
    const roomId = typeof req.query.roomId === 'string' ? req.query.roomId : '';
    const devices = store.devices.get(req.authUser!.homeId) ?? [];
    res.json(roomId ? devices.filter((d) => d.roomId === roomId) : devices);
  });

  app.post('/api/devices', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'guest') {
      res.status(403).json({ error: 'Guests cannot add devices.' });
      return;
    }
    const parsed = deviceCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid device configuration.' });
      return;
    }
    const rooms = store.rooms.get(user.homeId) ?? [];
    const room = rooms.find((r) => r.id === parsed.data.roomId);
    if (!room) {
      res.status(404).json({ error: 'Selected room does not exist.' });
      return;
    }
    const defaultRated =
      parsed.data.ratedWatts ??
      (parsed.data.deviceType === 'ac'
        ? 1400
        : parsed.data.deviceType === 'smart_plug'
        ? 250
        : parsed.data.deviceType === 'fan'
        ? 65
        : 22);
    const defaultState: Device['state'] =
      parsed.data.deviceType === 'light'
        ? { brightness: 80, color: '#8B5CF6' }
        : parsed.data.deviceType === 'fan'
        ? { speed: 3 }
        : parsed.data.deviceType === 'ac'
        ? { temperature: 24, mode: 'cool', fanSpeed: 'auto' }
        : { voltage: 230, currentAmps: 0 };

    const device: Device = {
      id: uid('dev'),
      homeId: user.homeId,
      roomId: room.id,
      roomName: room.name,
      name: parsed.data.name,
      deviceType: parsed.data.deviceType,
      isOn: false,
      isOnline: parsed.data.isSimulated,
      isSimulated: parsed.data.isSimulated,
      mqttTopic: parsed.data.mqttTopic || '',
      powerWatts: 0,
      ratedWatts: defaultRated,
      state: defaultState,
      lastSeen: new Date().toISOString(),
    };

    const devices = store.devices.get(user.homeId) ?? [];
    devices.push(device);
    store.devices.set(user.homeId, devices);
    pushActivity(
      store,
      user.homeId,
      user.fullName,
      `Added ${device.name}`,
      `${device.roomName} · ${device.isSimulated ? 'Simulated' : 'ESP32 MQTT (awaiting connection)'}`,
      device.isSimulated
    );
    broadcastHomeEvent(user.homeId, 'device_updated', device);
    res.status(201).json(device);
  });

  app.delete('/api/devices/:deviceId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'guest') {
      res.status(403).json({ error: 'Guests cannot remove devices.' });
      return;
    }
    const devices = store.devices.get(user.homeId) ?? [];
    const idx = devices.findIndex((d) => d.id === req.params.deviceId);
    if (idx === -1) {
      res.status(404).json({ error: 'Device not found.' });
      return;
    }
    const [removed] = devices.splice(idx, 1);
    pushActivity(store, user.homeId, user.fullName, `Removed ${removed.name}`, removed.roomName || '', removed.isSimulated);
    broadcastHomeEvent(user.homeId, 'device_updated', { deletedId: removed.id });
    res.json({ status: 'deleted', deviceId: removed.id });
  });

  app.post('/api/devices/:deviceId/command', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const devices = store.devices.get(user.homeId) ?? [];
    const device = devices.find((d) => d.id === req.params.deviceId);
    if (!device) {
      res.status(404).json({ error: 'Device not found.' });
      return;
    }

    const validation = validateDeviceCommand(device.deviceType, req.body ?? {});
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (!device.isSimulated) {
      device.isOnline = false;
      res.status(503).json({
        error:
          'Hardware device unreachable: MQTT broker is not connected in this environment. Switch to a simulated device to test commands.',
      });
      return;
    }

    const updated = applyDeviceStateUpdate(
      store,
      device,
      validation.command,
      user.fullName,
      'ui'
    );
    broadcastHomeEvent(user.homeId, 'device_updated', updated);
    res.json({
      commandId: uid('cmd'),
      status: 'confirmed',
      device: updated,
    });
  });

  // Sensors
  app.get('/api/sensors', requireAuth, (req: AuthedRequest, res) => {
    res.json(store.sensors.get(req.authUser!.homeId) ?? []);
  });

  // Energy Analytics
  app.get('/api/energy', requireAuth, (req: AuthedRequest, res) => {
    const home = store.homes.get(req.authUser!.homeId)!;
    const devices = store.devices.get(home.id) ?? [];
    const readings = store.energyReadings.get(home.id) ?? [];
    const projection = computeEnergyProjection(devices, home.electricityRatePerKwh);

    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const factors = [0.88, 0.94, 0.91, 1.06, 1.12, 1.18, 0.97];
    const weeklyBreakdown = days.map((day, idx) => ({
      day,
      kwh: round2(Math.max(1.2, projection.dailyKwh * factors[idx])),
      isSimulated: true,
    }));

    const applianceUsage = [...devices]
      .sort((a, b) => b.powerWatts - a.powerWatts)
      .map((d) => ({
        id: d.id,
        name: d.name,
        roomName: d.roomName || '',
        deviceType: d.deviceType,
        liveWatts: d.powerWatts,
        dailyKwh: round2(
          d.isOn
            ? (d.powerWatts * (d.deviceType === 'ac' ? 7.5 : d.deviceType === 'fan' ? 9 : 6)) / 1000
            : 0
        ),
        isOn: d.isOn,
        isSimulated: d.isSimulated,
      }));

    res.json({
      isSimulated: devices.some((d) => d.isSimulated),
      ...projection,
      currency: home.currency,
      ratePerKwh: home.electricityRatePerKwh,
      timeline: readings.map((r) => ({
        time: r.label,
        watts: r.watts,
        kwh: r.kwh,
        isSimulated: r.isSimulated,
      })),
      weeklyBreakdown,
      applianceUsage,
      recommendations: generateEnergyRecommendations(devices, home.awayMode),
    });
  });

  // Notifications & Activity Logs
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    res.json(store.notifications.get(req.authUser!.homeId) ?? []);
  });

  app.post('/api/notifications/:notifId/read', requireAuth, (req: AuthedRequest, res) => {
    const list = store.notifications.get(req.authUser!.homeId) ?? [];
    const target = list.find((n) => n.id === req.params.notifId);
    if (!target) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    target.isRead = true;
    res.json(target);
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const list = store.notifications.get(req.authUser!.homeId) ?? [];
    for (const n of list) n.isRead = true;
    res.json({ status: 'ok' });
  });

  app.get('/api/activities', requireAuth, (req: AuthedRequest, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const list = store.activities.get(req.authUser!.homeId) ?? [];
    const filtered = q
      ? list.filter(
          (a) =>
            a.action.toLowerCase().includes(q) ||
            a.actor.toLowerCase().includes(q) ||
            a.details.toLowerCase().includes(q)
        )
      : list;
    res.json(filtered);
  });

  // Automation CRUD + Manual Test Trigger
  app.get('/api/automation', requireAuth, (req: AuthedRequest, res) => {
    res.json(store.automations.get(req.authUser!.homeId) ?? []);
  });

  app.post('/api/automation', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'guest') {
      res.status(403).json({ error: 'Guests cannot create automation rules.' });
      return;
    }
    const parsed = automationCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid automation rule.' });
      return;
    }
    const devices = store.devices.get(user.homeId) ?? [];
    const device = devices.find((d) => d.id === parsed.data.actionConfig.deviceId);
    if (!device) {
      res.status(404).json({ error: 'Target device not found.' });
      return;
    }
    const rule: AutomationRule = {
      id: uid('auto'),
      homeId: user.homeId,
      name: parsed.data.name,
      description:
        parsed.data.description ||
        `When ${parsed.data.triggerType} triggers, update ${device.name}.`,
      enabled: parsed.data.enabled,
      triggerType: parsed.data.triggerType,
      triggerConfig: parsed.data.triggerConfig,
      actionConfig: {
        deviceId: device.id,
        deviceName: device.name,
        command: parsed.data.actionConfig.command,
      },
      createdAt: new Date().toISOString(),
    };
    const rules = store.automations.get(user.homeId) ?? [];
    rules.unshift(rule);
    store.automations.set(user.homeId, rules);
    pushActivity(store, user.homeId, user.fullName, `Created rule ${rule.name}`, rule.description, true);
    res.status(201).json(rule);
  });

  app.put('/api/automation/:ruleId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'guest') {
      res.status(403).json({ error: 'Guests cannot update automation rules.' });
      return;
    }
    const rules = store.automations.get(user.homeId) ?? [];
    const rule = rules.find((r) => r.id === req.params.ruleId);
    if (!rule) {
      res.status(404).json({ error: 'Automation rule not found.' });
      return;
    }
    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().trim().max(240).optional(),
      enabled: z.boolean().optional(),
      triggerType: z.enum(['schedule', 'sensor', 'away_mode']).optional(),
      triggerConfig: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid automation update.' });
      return;
    }
    if (parsed.data.name !== undefined) rule.name = parsed.data.name;
    if (parsed.data.description !== undefined) rule.description = parsed.data.description;
    if (parsed.data.enabled !== undefined) rule.enabled = parsed.data.enabled;
    if (parsed.data.triggerType !== undefined) rule.triggerType = parsed.data.triggerType;
    if (parsed.data.triggerConfig !== undefined) {
      rule.triggerConfig = { ...rule.triggerConfig, ...parsed.data.triggerConfig } as AutomationRule['triggerConfig'];
    }
    res.json(rule);
  });

  app.post('/api/automation/:ruleId/run', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const rules = store.automations.get(user.homeId) ?? [];
    const rule = rules.find((r) => r.id === req.params.ruleId);
    if (!rule) {
      res.status(404).json({ error: 'Automation rule not found.' });
      return;
    }
    const devices = store.devices.get(user.homeId) ?? [];
    const target = devices.find((d) => d.id === rule.actionConfig.deviceId);
    if (!target) {
      res.status(404).json({ error: 'Target device no longer exists.' });
      return;
    }
    if (!target.isSimulated) {
      res.status(503).json({ error: 'Cannot execute rule on offline hardware device (MQTT not connected).' });
      return;
    }
    applyDeviceStateUpdate(
      store,
      target,
      rule.actionConfig.command,
      `Manual run: ${rule.name}`,
      'automation'
    );
    rule.lastTriggeredAt = new Date().toISOString();
    pushNotification(
      store,
      user.homeId,
      'automation',
      'info',
      `Rule Executed: ${rule.name}`,
      `${user.fullName} ran "${rule.name}" on ${target.name}.`
    );
    broadcastHomeEvent(user.homeId, 'device_updated', target);
    res.json({ status: 'executed', rule, device: target });
  });

  app.delete('/api/automation/:ruleId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'guest') {
      res.status(403).json({ error: 'Guests cannot delete automation rules.' });
      return;
    }
    const rules = store.automations.get(user.homeId) ?? [];
    const idx = rules.findIndex((r) => r.id === req.params.ruleId);
    if (idx === -1) {
      res.status(404).json({ error: 'Automation rule not found.' });
      return;
    }
    rules.splice(idx, 1);
    res.json({ status: 'deleted' });
  });

  // AI Home Assistant (Gemini Interactions API + tool calling)
  app.get('/api/ai/history', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const key = `${user.homeId}:${user.id}`;
    res.json(store.chatHistory.get(key) ?? []);
  });

  app.post('/api/ai/chat', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const schema = z.object({ message: z.string().trim().min(1).max(1500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a message for the AI Assistant.' });
      return;
    }

    const key = `${user.homeId}:${user.id}`;
    const history = store.chatHistory.get(key) ?? [];
    const userMsg: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      content: parsed.data.message,
      createdAt: new Date().toISOString(),
    };
    history.push(userMsg);
    store.chatHistory.set(key, history.slice(-60));

    try {
      const result = await runHomeAIChat(store, user.homeId, user.id, parsed.data.message);
      const assistantMsg: ChatMessage = {
        id: uid('msg'),
        role: 'assistant',
        content: result.reply,
        toolCalls: result.toolCalls,
        pendingConfirmation: result.pendingConfirmation,
        createdAt: new Date().toISOString(),
      };
      const updated = store.chatHistory.get(key) ?? [];
      updated.push(assistantMsg);
      store.chatHistory.set(key, updated.slice(-60));
      res.json(assistantMsg);
    } catch (err) {
      const e = err as Error & { statusCode?: number; status?: number };
      const code = e.statusCode || e.status || 502;
      const message =
        code === 503
          ? e.message
          : `Gemini API request failed: ${e.message || 'Please check your API key configuration in Settings > Secrets.'}`;
      res.status(code >= 400 && code < 600 ? code : 502).json({ error: message });
    }
  });

  app.post('/api/ai/confirm', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const schema = z.object({
      actionId: z.string().min(1),
      approved: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid confirmation request.' });
      return;
    }

    const pending = store.pendingActions.get(parsed.data.actionId);
    if (!pending || pending.homeId !== user.homeId || pending.userId !== user.id) {
      res.status(404).json({ error: 'This confirmation request has expired or was already processed.' });
      return;
    }
    store.pendingActions.delete(parsed.data.actionId);

    if (Date.now() > pending.expiresAt) {
      res.status(410).json({ error: 'Confirmation window expired. Please ask again.' });
      return;
    }

    const key = `${user.homeId}:${user.id}`;
    const history = store.chatHistory.get(key) ?? [];
    for (const msg of history) {
      if (msg.pendingConfirmation?.actionId === parsed.data.actionId) {
        msg.pendingConfirmation = null;
      }
    }

    if (!parsed.data.approved) {
      const cancelMsg: ChatMessage = {
        id: uid('msg'),
        role: 'assistant',
        content: 'Action cancelled. No devices or automation rules were changed.',
        createdAt: new Date().toISOString(),
      };
      history.push(cancelMsg);
      res.json({ status: 'cancelled', message: cancelMsg });
      return;
    }

    if (pending.type === 'control_device' && pending.deviceIds && pending.command) {
      const devices = store.devices.get(user.homeId) ?? [];
      let changed = 0;
      const offlineNames: string[] = [];
      for (const devId of pending.deviceIds) {
        const dev = devices.find((d) => d.id === devId);
        if (!dev) continue;
        if (!dev.isSimulated) {
          offlineNames.push(dev.name);
          continue;
        }
        applyDeviceStateUpdate(
          store,
          dev,
          pending.command,
          `AI Assistant (${user.fullName})`,
          'ai'
        );
        broadcastHomeEvent(user.homeId, 'device_updated', dev);
        changed++;
      }
      const text =
        offlineNames.length > 0
          ? `Executed on ${changed} simulated device(s). Skipped offline hardware: ${offlineNames.join(', ')}.`
          : `Confirmed and applied to ${changed} device(s).`;
      const doneMsg: ChatMessage = {
        id: uid('msg'),
        role: 'assistant',
        content: text,
        createdAt: new Date().toISOString(),
      };
      history.push(doneMsg);
      res.json({ status: 'executed', message: doneMsg });
      return;
    }

    if (pending.type === 'create_automation' && pending.rulePayload) {
      const rules = store.automations.get(user.homeId) ?? [];
      const newRule: AutomationRule = {
        id: uid('auto'),
        homeId: user.homeId,
        ...pending.rulePayload,
        createdAt: new Date().toISOString(),
      };
      rules.unshift(newRule);
      store.automations.set(user.homeId, rules);
      pushActivity(
        store,
        user.homeId,
        `AI Assistant (${user.fullName})`,
        `Created rule ${newRule.name}`,
        newRule.description,
        true
      );
      const doneMsg: ChatMessage = {
        id: uid('msg'),
        role: 'assistant',
        content: `Automation rule "${newRule.name}" has been created and enabled.`,
        createdAt: new Date().toISOString(),
      };
      history.push(doneMsg);
      res.json({ status: 'executed', message: doneMsg, rule: newRule });
      return;
    }

    res.status(400).json({ error: 'Unsupported pending action.' });
  });

  // Return JSON 404 for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend middleware (Vite in dev, static dist in prod)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Home Controller AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
