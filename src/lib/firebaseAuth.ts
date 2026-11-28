import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '@/firebase-applet-config.json';

export const PRIMARY_ADMIN_EMAIL = 'aashishbhumarkar888@gmail.com';

let cachedAuth: Auth | null = null;

export function getFirebaseAuthClient(): Auth | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (cachedAuth) {
    return cachedAuth;
  }
  if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId) {
    return null;
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  // Authentication only — all persistent records stay in Supabase PostgreSQL.
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export async function signInWithGooglePopup(): Promise<User> {
  const auth = getFirebaseAuthClient();
  if (!auth) {
    throw new Error('Firebase Authentication configuration is not available.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(auth, provider);
  return credential.user;
}

export async function signOutFirebaseUser(): Promise<void> {
  const auth = getFirebaseAuthClient();
  if (!auth) return;
  await signOut(auth);
}

export function isAuthorizedOfficerAdmin(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}
