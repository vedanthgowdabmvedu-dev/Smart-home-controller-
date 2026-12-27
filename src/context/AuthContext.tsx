import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import type { HomeInfo, HomeMember, UserProfile } from '../types';
import { apiRequest, setApiToken } from '../services/api';
import {
  auth,
  diagnoseFirebaseAuthError,
  firebaseConfigSummary,
  googleProvider,
  syncUserProfileToFirestore,
  type AuthDiagnosticError,
} from '../firebase';

interface AuthSessionResponse {
  token: string;
  user: UserProfile;
  home: HomeInfo;
  members: HomeMember[];
}

export interface LastAuthDebugState {
  status: 'idle' | 'ok' | 'error';
  code?: string;
  message?: string;
  hint?: string;
  firestoreWarning?: string;
  timestamp?: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  home: HomeInfo | null;
  members: HomeMember[];
  loading: boolean;
  firebaseAuthReady: boolean;
  firebaseConfigured: boolean;
  firebaseProjectId: string;
  firebaseAuthDomain: string;
  serverFirebaseReady: boolean;
  lastAuthDebug: LastAuthDebugState;
  liveRevision: number;
  geminiConfigured: boolean;
  mqttConfigured: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<AuthDiagnosticError | null>;
  enterDemoMode: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setHomeState: (home: HomeInfo) => void;
  setUserState: (user: UserProfile) => void;
  setMembersState: (members: HomeMember[]) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [home, setHome] = useState<HomeInfo | null>(null);
  const [members, setMembers] = useState<HomeMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [serverFirebaseReady, setServerFirebaseReady] = useState(false);
  const [firebaseProjectId, setFirebaseProjectId] = useState(firebaseConfigSummary.projectId);
  const [firebaseAuthDomain, setFirebaseAuthDomain] = useState(firebaseConfigSummary.authDomain);
  const [lastAuthDebug, setLastAuthDebug] = useState<LastAuthDebugState>({ status: 'idle' });
  const [liveRevision, setLiveRevision] = useState(0);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [mqttConfigured, setMqttConfigured] = useState(false);

  const applySession = useCallback((res: AuthSessionResponse) => {
    setApiToken(res.token);
    setUser(res.user);
    setHome(res.home);
    setMembers(res.members);
  }, []);

  const enterDemoMode = useCallback(async () => {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/demo', { method: 'POST' });
    applySession(res);
  }, [applySession]);

  // Track Firebase Auth readiness gate via onAuthStateChanged
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, () => {
      setFirebaseAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Initial health check & optional ?autostart=1 entry into simulation mode
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const health = await apiRequest<{
          geminiConfigured: boolean;
          mqttConfigured: boolean;
          firebaseConfigured?: boolean;
          firebaseProjectId?: string;
          firebaseAuthDomain?: string;
        }>('/api/health');
        if (active) {
          setGeminiConfigured(Boolean(health.geminiConfigured));
          setMqttConfigured(Boolean(health.mqttConfigured));
          setServerFirebaseReady(Boolean(health.firebaseConfigured));
          if (health.firebaseProjectId) setFirebaseProjectId(health.firebaseProjectId);
          if (health.firebaseAuthDomain) setFirebaseAuthDomain(health.firebaseAuthDomain);
        }
      } catch {
        // server unreachable handled in UI
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        try {
          const res = await apiRequest<AuthSessionResponse>('/api/auth/demo', { method: 'POST' });
          if (active) applySession(res);
        } catch {
          // stay on login screen if request fails
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [applySession]);

  // Subscribe to Server-Sent Events when authenticated
  useEffect(() => {
    if (!user || !home) return;
    let source: EventSource | null = null;
    let cancelled = false;

    (async () => {
      try {
        const { ticket } = await apiRequest<{ ticket: string }>('/api/auth/sse-ticket', {
          method: 'POST',
        });
        if (cancelled) return;
        source = new EventSource(`/api/stream?ticket=${encodeURIComponent(ticket)}`);
        const bump = () => setLiveRevision((n) => n + 1);
        source.addEventListener('telemetry', bump);
        source.addEventListener('device_updated', bump);
        source.addEventListener('rooms_updated', bump);
        source.addEventListener('home_updated', (ev) => {
          try {
            const payload = JSON.parse((ev as MessageEvent).data) as { home?: HomeInfo };
            if (payload.home) setHome(payload.home);
          } catch {
            bump();
          }
        });
      } catch {
        // ignore transient SSE setup failures
      }
    })();

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [user?.id, home?.id]);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    applySession(res);
  };

  const register = async (fullName: string, email: string, password: string) => {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    });
    applySession(res);
  };

  const loginWithGoogle = async (): Promise<AuthDiagnosticError | null> => {
    if (!firebaseConfigSummary.configured) {
      const diag: AuthDiagnosticError = {
        code: 'auth/unconfigured-client',
        message: 'Firebase client configuration is missing or incomplete.',
        hint: 'Ensure firebase-applet-config.json contains valid projectId, apiKey, and authDomain values.',
      };
      setLastAuthDebug({
        status: 'error',
        code: diag.code,
        message: diag.message,
        hint: diag.hint,
        timestamp: new Date().toLocaleTimeString(),
      });
      return diag;
    }

    try {
      // Popup flow is recommended for iframe preview environments
      const credential = await signInWithPopup(auth, googleProvider);
      const idToken = await credential.user.getIdToken(true);

      const res = await apiRequest<AuthSessionResponse>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });

      let firestoreWarning: string | undefined;
      try {
        await syncUserProfileToFirestore(credential.user);
      } catch (fsErr) {
        firestoreWarning =
          fsErr instanceof Error ? fsErr.message : 'Unable to sync profile to Firestore.';
        console.warn('Firestore profile sync warning:', firestoreWarning);
      }

      setLastAuthDebug({
        status: 'ok',
        code: 'auth/success',
        message: `Signed in as ${credential.user.email || 'Google user'}`,
        firestoreWarning,
        timestamp: new Date().toLocaleTimeString(),
      });

      applySession(res);
      return null;
    } catch (err) {
      // Preserve backend verification errors if /api/auth/firebase rejected the token
      if (err instanceof Error && err.name === 'ApiError') {
        const diag: AuthDiagnosticError = {
          code: 'server/token-verification-failed',
          message: err.message,
          hint: 'Confirm the server and client share the same Firebase projectId and that your Google email is verified.',
        };
        setLastAuthDebug({
          status: 'error',
          code: diag.code,
          message: diag.message,
          hint: diag.hint,
          timestamp: new Date().toLocaleTimeString(),
        });
        return diag;
      }

      const diag = diagnoseFirebaseAuthError(err);
      setLastAuthDebug({
        status: 'error',
        code: diag.code,
        message: diag.message,
        hint: diag.hint,
        timestamp: new Date().toLocaleTimeString(),
      });
      return diag;
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear client session regardless
    }
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore if signed in via local/demo session only
    }
    setApiToken(null);
    setUser(null);
    setHome(null);
    setMembers([]);
  };

  const refreshProfile = useCallback(async () => {
    const res = await apiRequest<{
      user: UserProfile;
      home: HomeInfo;
      members: HomeMember[];
    }>('/api/auth/me');
    setUser(res.user);
    setHome(res.home);
    setMembers(res.members);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        home,
        members,
        loading,
        firebaseAuthReady,
        firebaseConfigured: firebaseConfigSummary.configured,
        firebaseProjectId,
        firebaseAuthDomain,
        serverFirebaseReady,
        lastAuthDebug,
        liveRevision,
        geminiConfigured,
        mqttConfigured,
        login,
        register,
        loginWithGoogle,
        enterDemoMode,
        logout,
        refreshProfile,
        setHomeState: setHome,
        setUserState: setUser,
        setMembersState: setMembers,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
