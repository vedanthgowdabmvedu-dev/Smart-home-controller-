import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const hasValidConfig = Boolean(
  firebaseConfig.projectId &&
    firebaseConfig.projectId !== 'remixed-project-id' &&
    firebaseConfig.apiKey &&
    firebaseConfig.authDomain
);

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Pass firestoreDatabaseId explicitly so Enterprise database is targeted correctly
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export const firebaseConfigSummary = {
  configured: hasValidConfig,
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  hasOAuthClientId: Boolean(firebaseConfig.oAuthClientId),
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (!hasValidConfig) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client is offline.');
    }
  }
}

void testConnection();

export interface AuthDiagnosticError {
  code: string;
  message: string;
  hint: string;
}

export function diagnoseFirebaseAuthError(error: unknown): AuthDiagnosticError {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : 'auth/unknown';
  const rawMessage = error instanceof Error ? error.message : String(error);
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  switch (rawCode) {
    case 'auth/popup-blocked':
      return {
        code: rawCode,
        message: 'Your browser blocked the Google Sign-In popup window.',
        hint: 'Allow popups for this site in your browser address bar, then try Continue with Google again.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code: rawCode,
        message: 'The Google Sign-In popup was closed before completing sign-in.',
        hint: 'Keep the popup open until your Google account finishes signing in.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code: rawCode,
        message: 'Another Google Sign-In request superseded this popup.',
        hint: 'Wait a moment and click Continue with Google once.',
      };
    case 'auth/unauthorized-domain':
      return {
        code: rawCode,
        message: `Domain "${currentHost}" is not authorized in Firebase Authentication.`,
        hint: `Add "${currentHost}" under Firebase Console → Authentication → Settings → Authorized domains for project "${firebaseConfig.projectId}".`,
      };
    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        message: 'Google Sign-In provider is disabled in Firebase Authentication.',
        hint: `Enable Google under Firebase Console → Authentication → Sign-in method for project "${firebaseConfig.projectId}".`,
      };
    case 'auth/network-request-failed':
      return {
        code: rawCode,
        message: 'Network request to Firebase Authentication failed.',
        hint: 'Check your internet connection, VPN, or browser extensions blocking googleapis.com.',
      };
    case 'auth/invalid-api-key':
    case 'auth/app-not-authorized':
    case 'auth/configuration-not-found':
      return {
        code: rawCode,
        message: 'Firebase Authentication configuration is invalid or incomplete.',
        hint: 'Verify that firebase-applet-config.json matches an active Firebase Web app with Authentication enabled.',
      };
    case 'auth/user-disabled':
      return {
        code: rawCode,
        message: 'This Google account has been disabled in Firebase Authentication.',
        hint: 'Contact the project administrator or sign in with a different Google account.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code: rawCode,
        message: 'An account already exists with this email using a different sign-in method.',
        hint: 'Sign in with your original email/password method for this address.',
      };
    default:
      return {
        code: rawCode,
        message: rawMessage || 'Unable to complete Google Sign-In.',
        hint: 'Open Google Auth Debug below to inspect project ID, authorized domain, and error details.',
      };
  }
}

function sanitizeAvatarUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().slice(0, 500);
  return trimmed.startsWith('https://') ? trimmed : '';
}

function sanitizeDisplayName(user: FirebaseUser): string {
  const candidate = user.displayName || user.email?.split('@')[0] || 'Resident';
  return candidate.trim().slice(0, 100) || 'Resident';
}

export async function syncUserProfileToFirestore(user: FirebaseUser): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const fullName = sanitizeDisplayName(user);
  const avatarUrl = sanitizeAvatarUrl(user.photoURL);
  const email = user.email.trim().slice(0, 200);

  let existsSnap;
  try {
    existsSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existsSnap.exists()) {
    try {
      await updateDoc(ref, {
        fullName,
        avatarUrl,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    return;
  }

  try {
    await setDoc(ref, {
      uid: user.uid,
      email,
      fullName,
      avatarUrl,
      provider: 'google.com',
      emailVerified: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
