import crypto from 'node:crypto';
import type {
  ActivityLogItem,
  AutomationRule,
  ChatMessage,
  Device,
  DeviceType,
  EnergyReading,
  HomeInfo,
  HomeMember,
  NotificationItem,
  PendingAIAction,
  Room,
  RoomType,
  Sensor,
  UserProfile,
  UserRole,
} from '../src/types.ts';
import {
  computeDeviceWatts,
  round1,
  round2,
  shouldTriggerRule,
} from '../src/utils/smartHomeLogic.ts';

export const ROOM_DEFAULT_IMAGES: Record<RoomType, string> = {
  living_room: '/src/assets/images/room_living_modern_1798226593514.jpg',
  bedroom: '/src/assets/images/room_bedroom_ambient_1798226603928.jpg',
  kitchen: '/src/assets/images/room_kitchen_sleek_1798226594043.jpg',
  bathroom: '/src/assets/images/room_bathroom_spa_1798226594609.jpg',
  study_room: '/src/assets/images/room_study_focus_1798226595309.jpg',
  custom: '',
};

export interface StoredUser extends UserProfile {
  passwordHash: string | null;
  homeId: string;
  role: UserRole;
  isDemo: boolean;
}

export interface StoredPendingAction extends PendingAIAction {
  homeId: string;
  userId: string;
  expiresAt: number;
  deviceIds?: string[];
  command?: Record<string, unknown>;
  rulePayload?: Omit<AutomationRule, 'id' | 'homeId' | 'createdAt'>;
}

export interface HomeStore {
  users: Map<string, StoredUser>; // by userId
  usersByEmail: Map<string, string>; // lowercased email -> userId
  homes: Map<string, HomeInfo>;
  members: Map<string, HomeMember[]>; // homeId -> members
  rooms: Map<string, Room[]>;
  devices: Map<string, Device[]>;
  sensors: Map<string, Sensor[]>;
  automations: Map<string, AutomationRule[]>;
  energyReadings: Map<string, EnergyReading[]>;
  notifications: Map<string, NotificationItem[]>;
  activities: Map<string, ActivityLogItem[]>;
  chatHistory: Map<string, ChatMessage[]>; // `${homeId}:${userId}`
  pendingActions: Map<string, StoredPendingAction>;
  sseTickets: Map<string, { homeId: string; userId: string; expiresAt: number }>;
  revokedTokens: Set<string>;
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function signSessionToken(userId: string, homeId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      homeId,
      jti: crypto.randomUUID(),
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string,
  store: HomeStore
): { userId: string; homeId: string; jti: string } | null {
  if (!token || !token.includes('.') || store.revokedTokens.has(token)) return null;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub: string;
      homeId: string;
      jti: string;
      exp: number;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return { userId: parsed.sub, homeId: parsed.homeId, jti: parsed.jti };
  } catch {
    return null;
  }
}

export function createStore(): HomeStore {
  return {
    users: new Map(),
    usersByEmail: new Map(),
    homes: new Map(),
    members: new Map(),
    rooms: new Map(),
    devices: new Map(),
    sensors: new Map(),
    automations: new Map(),
    energyReadings: new Map(),
    notifications: new Map(),
    activities: new Map(),
    chatHistory: new Map(),
    pendingActions: new Map(),
    sseTickets: new Map(),
    revokedTokens: new Set(),
  };
}

function nowTimeLabel(offsetMinutes = 0): string {
  const d = new Date(Date.now() + offsetMinutes * 60_000);
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function seedHomeForUser(
  store: HomeStore,
  user: { id: string; fullName: string; email: string; role: UserRole },
  homeName?: string
): HomeInfo {
  const firstName = user.fullName.split(' ')[0] || 'My';
  const homeId = uid('home');
  const home: HomeInfo = {
    id: homeId,
    name: homeName || `${firstName}'s Residence`,
    address: 'Simulation Environment',
    awayMode: false,
    electricityRatePerKwh: 0.16,
    currency: '$',
    role: user.role,
  };
  store.homes.set(homeId, home);

  store.members.set(homeId, [
    {
      id: uid('mem'),
      fullName: user.fullName,
      email: user.email,
      role: 'owner',
      addedAt: new Date().toISOString(),
    },
  ]);

  const nowIso = new Date().toISOString();
  const roomDefs: { name: string; type: RoomType; temp: number; hum: number }[] = [
    { name: 'Living Room', type: 'living_room', temp: 23.6, hum: 46 },
    { name: 'Bedroom', type: 'bedroom', temp: 22.4, hum: 49 },
    { name: 'Kitchen', type: 'kitchen', temp: 24.9, hum: 53 },
    { name: 'Bathroom', type: 'bathroom', temp: 23.8, hum: 61 },
    { name: 'Study Room', type: 'study_room', temp: 22.9, hum: 44 },
  ];

  const roomMap = new Map<RoomType, Room>();
  const rooms: Room[] = roomDefs.map((def) => {
    const r: Room = {
      id: uid('room'),
      homeId,
      name: def.name,
      roomType: def.type,
      temperature: def.temp,
      humidity: def.hum,
      imageUrl: ROOM_DEFAULT_IMAGES[def.type],
      devicesCount: 0,
      activeDevicesCount: 0,
    };
    roomMap.set(def.type, r);
    return r;
  });
  store.rooms.set(homeId, rooms);

  const mkDevice = (
    roomType: RoomType,
    name: string,
    deviceType: DeviceType,
    isOn: boolean,
    ratedWatts: number,
    state: Device['state'],
    isSimulated = true
  ): Device => {
    const room = roomMap.get(roomType)!;
    return {
      id: uid('dev'),
      homeId,
      roomId: room.id,
      roomName: room.name,
      name,
      deviceType,
      isOn,
      isOnline: isSimulated,
      isSimulated,
      mqttTopic: isSimulated ? '' : `smarthome/${homeId}/devices/${name.toLowerCase().replace(/\s+/g, '_')}/cmd`,
      powerWatts: computeDeviceWatts(deviceType, isOn, ratedWatts, state),
      ratedWatts,
      state,
      lastSeen: nowIso,
    };
  };

  const devices: Device[] = [
    mkDevice('living_room', 'Living Room Cove Light', 'light', true, 32, {
      brightness: 82,
      color: '#F59E0B',
    }),
    mkDevice('living_room', 'Living Room AC', 'ac', true, 1450, {
      temperature: 23,
      mode: 'cool',
      fanSpeed: 'auto',
    }),
    mkDevice('living_room', 'Media Console Plug', 'smart_plug', true, 140, {
      voltage: 230,
      currentAmps: 0.4,
    }),
    mkDevice('bedroom', 'Headboard Ambient Light', 'light', true, 18, {
      brightness: 60,
      color: '#8B5CF6',
    }),
    mkDevice('bedroom', 'Bedroom Ceiling Fan', 'fan', true, 68, { speed: 3 }),
    mkDevice('bedroom', 'Bedroom AC', 'ac', false, 1300, {
      temperature: 22,
      mode: 'eco',
      fanSpeed: 'low',
    }),
    mkDevice('kitchen', 'Kitchen Island Light', 'light', true, 26, {
      brightness: 95,
      color: '#FFE8C2',
    }),
    mkDevice('kitchen', 'Espresso Machine Plug', 'smart_plug', false, 950, {
      voltage: 230,
      currentAmps: 0,
    }),
    mkDevice('bathroom', 'Mirror Halo Light', 'light', false, 20, {
      brightness: 70,
      color: '#E0F2FE',
    }),
    mkDevice('bathroom', 'Exhaust Fan', 'fan', false, 35, { speed: 2 }),
    mkDevice('study_room', 'Desk Backlight Strip', 'light', true, 22, {
      brightness: 76,
      color: '#6366F1',
    }),
    mkDevice('study_room', 'Workstation Smart Plug', 'smart_plug', true, 190, {
      voltage: 230,
      currentAmps: 0.5,
    }),
  ];
  store.devices.set(homeId, devices);

  const mkHistory = (base: number, spread: number) =>
    Array.from({ length: 12 }, (_, idx) => ({
      timestamp: nowTimeLabel((idx - 11) * 5),
      value: round1(base + Math.sin(idx * 0.7) * spread),
    }));

  const sensors: Sensor[] = [
    {
      id: uid('sen'),
      homeId,
      roomId: roomMap.get('living_room')!.id,
      roomName: 'Living Room',
      name: 'Living Room Climate Temp',
      sensorType: 'temperature',
      value: 23.6,
      unit: '°C',
      statusText: 'Optimal',
      isOnline: true,
      isSimulated: true,
      history: mkHistory(23.6, 0.5),
      updatedAt: nowIso,
    },
    {
      id: uid('sen'),
      homeId,
      roomId: roomMap.get('living_room')!.id,
      roomName: 'Living Room',
      name: 'Living Room Humidity',
      sensorType: 'humidity',
      value: 46,
      unit: '%',
      statusText: 'Comfortable',
      isOnline: true,
      isSimulated: true,
      history: mkHistory(46, 3),
      updatedAt: nowIso,
    },
    {
      id: uid('sen'),
      homeId,
      roomId: roomMap.get('living_room')!.id,
      roomName: 'Living Room',
      name: 'Air Quality Monitor',
      sensorType: 'air_quality',
      value: 32,
      unit: 'AQI',
      statusText: 'Good',
      isOnline: true,
      isSimulated: true,
      history: mkHistory(32, 6),
      updatedAt: nowIso,
    },
    {
      id: uid('sen'),
      homeId,
      roomId: roomMap.get('living_room')!.id,
      roomName: 'Living Room',
      name: 'Front Entry Door',
      sensorType: 'door_window',
      value: 0,
      unit: 'state',
      statusText: 'Closed',
      isOnline: true,
      isSimulated: true,
      history: mkHistory(0, 0),
      updatedAt: nowIso,
    },
    {
      id: uid('sen'),
      homeId,
      roomId: roomMap.get('bedroom')!.id,
      roomName: 'Bedroom',
      name: 'Bedroom Occupancy Motion',
      sensorType: 'motion',
      value: 0,
      unit: 'state',
      statusText: 'Clear',
      isOnline: true,
      isSimulated: true,
      history: mkHistory(0, 0),
      updatedAt: nowIso,
    },
    {
      id: uid('sen'),
      homeId,
      roomId: roomMap.get('kitchen')!.id,
      roomName: 'Kitchen',
      name: 'Kitchen Air Quality',
      sensorType: 'air_quality',
      value: 41,
      unit: 'AQI',
      statusText: 'Good',
      isOnline: true,
      isSimulated: true,
      history: mkHistory(41, 7),
      updatedAt: nowIso,
    },
  ];
  store.sensors.set(homeId, sensors);

  const bedroomLight = devices.find((d) => d.name === 'Headboard Ambient Light')!;
  const livingAC = devices.find((d) => d.name === 'Living Room AC')!;
  const kitchenLight = devices.find((d) => d.name === 'Kitchen Island Light')!;

  store.automations.set(homeId, [
    {
      id: uid('auto'),
      homeId,
      name: 'Morning Wake-up Light',
      description: 'If time is 06:00, turn on Headboard Ambient Light at 75%.',
      enabled: true,
      triggerType: 'schedule',
      triggerConfig: { time: '06:00' },
      actionConfig: {
        deviceId: bedroomLight.id,
        deviceName: bedroomLight.name,
        command: { isOn: true, brightness: 75 },
      },
      createdAt: nowIso,
    },
    {
      id: uid('auto'),
      homeId,
      name: 'Motion Hallway Illumination',
      description: 'If motion is detected, turn on Kitchen Island Light.',
      enabled: true,
      triggerType: 'sensor',
      triggerConfig: { sensorType: 'motion', operator: '==', value: 1 },
      actionConfig: {
        deviceId: kitchenLight.id,
        deviceName: kitchenLight.name,
        command: { isOn: true },
      },
      createdAt: nowIso,
    },
    {
      id: uid('auto'),
      homeId,
      name: 'Away Mode Climate Saver',
      description: 'If nobody is home, turn off Living Room AC.',
      enabled: true,
      triggerType: 'away_mode',
      triggerConfig: { away: true },
      actionConfig: {
        deviceId: livingAC.id,
        deviceName: livingAC.name,
        command: { isOn: false },
      },
      createdAt: nowIso,
    },
  ]);

  const currentWatts = round1(devices.reduce((s, d) => s + (d.isOn ? d.powerWatts : 0), 0));
  const readings: EnergyReading[] = Array.from({ length: 12 }, (_, idx) => {
    const wave = Math.sin(idx * 0.55) * 180 + (idx - 6) * 18;
    const watts = round1(Math.max(180, currentWatts + wave));
    return {
      id: uid('eng'),
      homeId,
      watts,
      kwh: round2((watts * 0.5) / 1000),
      isSimulated: true,
      recordedAt: new Date(Date.now() + (idx - 11) * 30 * 60_000).toISOString(),
      label: nowTimeLabel((idx - 11) * 30),
    };
  });
  store.energyReadings.set(homeId, readings);

  store.notifications.set(homeId, [
    {
      id: uid('ntf'),
      homeId,
      category: 'system',
      severity: 'info',
      title: 'Simulation Mode Active',
      message:
        'Virtual devices, room sensors, and energy metering are running so every feature works without physical ESP32 hardware.',
      isRead: false,
      createdAt: nowIso,
    },
    {
      id: uid('ntf'),
      homeId,
      category: 'automation',
      severity: 'info',
      title: 'Automation Rules Ready',
      message: '3 rules are enabled for morning wake-up lighting, motion response, and Away Mode savings.',
      isRead: false,
      createdAt: new Date(Date.now() - 60_000 * 18).toISOString(),
    },
  ]);

  store.activities.set(homeId, [
    {
      id: uid('act'),
      homeId,
      actor: 'System',
      action: 'Initialized simulated home',
      details: `${rooms.length} rooms, ${devices.length} devices, ${sensors.length} sensors loaded`,
      isSimulated: true,
      createdAt: nowIso,
    },
    {
      id: uid('act'),
      homeId,
      actor: 'Automation Engine',
      action: 'Verified Active Schedules',
      details: 'Morning Wake-up Light scheduled for 06:00',
      isSimulated: true,
      createdAt: new Date(Date.now() - 60_000 * 12).toISOString(),
    },
  ]);

  return home;
}

export function getOrCreateDemoUser(store: HomeStore): StoredUser {
  const email = 'alex.mercer@smarthome.local';
  const existingId = store.usersByEmail.get(email);
  if (existingId && store.users.has(existingId)) {
    return store.users.get(existingId)!;
  }

  const userId = uid('usr');
  const home = seedHomeForUser(
    store,
    { id: userId, fullName: 'Alex Mercer', email, role: 'owner' },
    'Mercer Residence'
  );
  const demoUser: StoredUser = {
    id: userId,
    email,
    fullName: 'Alex Mercer',
    avatarUrl: '',
    language: 'en',
    theme: 'dark',
    notificationsEnabled: true,
    emailVerified: true,
    passwordHash: null,
    homeId: home.id,
    role: 'owner',
    isDemo: true,
  };
  store.users.set(userId, demoUser);
  store.usersByEmail.set(email, userId);
  return demoUser;
}

export function enrichRoomsWithCounts(store: HomeStore, homeId: string): Room[] {
  const rooms = store.rooms.get(homeId) ?? [];
  const devices = store.devices.get(homeId) ?? [];
  return rooms.map((r) => {
    const rDevs = devices.filter((d) => d.roomId === r.id);
    return {
      ...r,
      devicesCount: rDevs.length,
      activeDevicesCount: rDevs.filter((d) => d.isOn).length,
    };
  });
}

export function pushActivity(
  store: HomeStore,
  homeId: string,
  actor: string,
  action: string,
  details: string,
  isSimulated = true
): ActivityLogItem {
  const item: ActivityLogItem = {
    id: uid('act'),
    homeId,
    actor,
    action,
    details,
    isSimulated,
    createdAt: new Date().toISOString(),
  };
  const list = store.activities.get(homeId) ?? [];
  store.activities.set(homeId, [item, ...list].slice(0, 120));
  return item;
}

export function pushNotification(
  store: HomeStore,
  homeId: string,
  category: NotificationItem['category'],
  severity: NotificationItem['severity'],
  title: string,
  message: string
): NotificationItem {
  const item: NotificationItem = {
    id: uid('ntf'),
    homeId,
    category,
    severity,
    title,
    message,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  const list = store.notifications.get(homeId) ?? [];
  store.notifications.set(homeId, [item, ...list].slice(0, 80));
  return item;
}

export function applyDeviceStateUpdate(
  store: HomeStore,
  device: Device,
  command: Partial<{
    isOn: boolean;
    brightness: number;
    color: string;
    speed: number;
    temperature: number;
    mode: 'cool' | 'eco' | 'dry' | 'fan' | 'auto';
    fanSpeed: 'low' | 'medium' | 'high' | 'auto';
  }>,
  actor: string,
  source: 'ui' | 'ai' | 'automation'
): Device {
  if (command.isOn !== undefined) {
    device.isOn = command.isOn;
  }
  const nextState: Device['state'] = { ...device.state };
  if (command.brightness !== undefined) nextState.brightness = command.brightness;
  if (command.color !== undefined) nextState.color = command.color;
  if (command.speed !== undefined) nextState.speed = command.speed;
  if (command.temperature !== undefined) nextState.temperature = command.temperature;
  if (command.mode !== undefined) nextState.mode = command.mode;
  if (command.fanSpeed !== undefined) nextState.fanSpeed = command.fanSpeed;

  device.state = nextState;
  device.powerWatts = computeDeviceWatts(device.deviceType, device.isOn, device.ratedWatts, nextState);
  device.lastSeen = new Date().toISOString();

  const summary =
    command.isOn !== undefined
      ? `${device.isOn ? 'Turned on' : 'Turned off'} ${device.name}`
      : `Adjusted ${device.name}`;
  pushActivity(
    store,
    device.homeId,
    actor,
    summary,
    `${source.toUpperCase()} · ${Object.entries(command)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(', ')}`,
    device.isSimulated
  );

  if (command.isOn !== undefined) {
    pushNotification(
      store,
      device.homeId,
      'device',
      'info',
      `${device.name} ${device.isOn ? 'ON' : 'OFF'}`,
      `${actor} switched ${device.name} ${device.isOn ? 'on' : 'off'} (${device.isSimulated ? 'Simulated' : 'Hardware'}).`
    );
  }

  return device;
}

export function runSimulationTick(
  store: HomeStore,
  broadcast: (homeId: string, event: string, data: unknown) => void
): void {
  const now = new Date();
  const timeLabel = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  for (const [homeId, home] of store.homes.entries()) {
    const rooms = store.rooms.get(homeId) ?? [];
    const devices = store.devices.get(homeId) ?? [];
    const sensors = store.sensors.get(homeId) ?? [];

    for (const room of rooms) {
      const acActive = devices.some(
        (d) => d.roomId === room.id && d.deviceType === 'ac' && d.isOn && d.isSimulated
      );
      const tempDrift = acActive ? -0.1 : (Math.random() - 0.48) * 0.14;
      room.temperature = round1(Math.max(19.0, Math.min(30.5, room.temperature + tempDrift)));
      room.humidity = Math.round(Math.max(36, Math.min(72, room.humidity + (Math.random() - 0.5) * 1.4)));
    }

    for (const sensor of sensors) {
      if (!sensor.isSimulated) continue;
      const room = rooms.find((r) => r.id === sensor.roomId);
      if (sensor.sensorType === 'temperature' && room) {
        sensor.value = room.temperature;
        sensor.statusText = room.temperature > 27 ? 'Warm' : room.temperature < 20 ? 'Cool' : 'Optimal';
      } else if (sensor.sensorType === 'humidity' && room) {
        sensor.value = room.humidity;
        sensor.statusText = room.humidity > 65 ? 'Humid' : room.humidity < 38 ? 'Dry' : 'Comfortable';
      } else if (sensor.sensorType === 'air_quality') {
        sensor.value = Math.round(Math.max(18, Math.min(92, sensor.value + (Math.random() - 0.5) * 4)));
        sensor.statusText = sensor.value <= 50 ? 'Good' : sensor.value <= 80 ? 'Moderate' : 'Poor';
      } else if (sensor.sensorType === 'motion') {
        const triggered = !home.awayMode && Math.random() < 0.08 ? 1 : 0;
        if (triggered === 1 && sensor.value === 0) {
          pushNotification(
            store,
            homeId,
            'sensor',
            'warning',
            'Motion Detected (Simulated)',
            `${sensor.name} reported movement in ${sensor.roomName}.`
          );
        }
        sensor.value = triggered;
        sensor.statusText = triggered === 1 ? 'Motion Detected' : 'Clear';
      }
      sensor.history = [...sensor.history.slice(-19), { timestamp: timeLabel, value: sensor.value }];
      sensor.updatedAt = now.toISOString();
    }

    const totalWatts = round1(
      devices.reduce((sum, d) => sum + (d.isOn && d.isSimulated ? d.powerWatts : 0), 0)
    );
    const readings = store.energyReadings.get(homeId) ?? [];
    readings.push({
      id: uid('eng'),
      homeId,
      watts: totalWatts,
      kwh: round2((totalWatts * (12 / 3600)) / 1000),
      isSimulated: true,
      recordedAt: now.toISOString(),
      label: timeLabel,
    });
    store.energyReadings.set(homeId, readings.slice(-24));

    // Evaluate enabled automation rules
    const rules = store.automations.get(homeId) ?? [];
    for (const rule of rules) {
      if (!shouldTriggerRule(rule, { hhmm: timeLabel, awayMode: home.awayMode, sensors })) continue;
      if (rule.lastTriggeredAt && Date.now() - Date.parse(rule.lastTriggeredAt) < 120_000) continue;

      const target = devices.find((d) => d.id === rule.actionConfig.deviceId);
      if (!target || !target.isSimulated) continue;
      if (
        rule.actionConfig.command.isOn !== undefined &&
        Object.keys(rule.actionConfig.command).length === 1 &&
        target.isOn === rule.actionConfig.command.isOn
      ) {
        continue;
      }

      applyDeviceStateUpdate(
        store,
        target,
        rule.actionConfig.command,
        `Automation: ${rule.name}`,
        'automation'
      );
      rule.lastTriggeredAt = now.toISOString();
      pushNotification(
        store,
        homeId,
        'automation',
        'info',
        `Rule Executed: ${rule.name}`,
        `Applied automated command to ${target.name}.`
      );
    }

    broadcast(homeId, 'telemetry', {
      totalWatts,
      timestamp: now.toISOString(),
    });
  }
}
