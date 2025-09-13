// src/firebase.ts
import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import {
  initializeAuth,
  getAuth,
  connectAuthEmulator,
  signInAnonymously,
  onAuthStateChanged,
  linkWithCredential,
  EmailAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  type User,
  type Auth,
  type AuthCredential,
} from "firebase/auth";
import {
  initializeFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";
import { Platform } from "react-native";

/**
 * Runtime & emulator flags
 */
const RUNTIME_ENV = String(process.env.EXPO_PUBLIC_ENV || "").toLowerCase(); // 'development' | 'preview' | 'production'
const USE_EMULATOR = RUNTIME_ENV === "development";

/**
 * IMPORTANT:
 * Console shows your bucket = gs://wardrobe-savvy.firebasestorage.app
 */
const firebaseConfig = {
  apiKey: "AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU",
  authDomain: "wardrobe-savvy.firebaseapp.com",
  projectId: "wardrobe-savvy",
  storageBucket: "wardrobe-savvy.firebasestorage.app",
  messagingSenderId: "259921065417",
  appId: "1:259921065417:web:7ad3d6b6372a5a3288a418",
};

/* -----------------------------------------------------------------------------
 *  Single app instance
 * ---------------------------------------------------------------------------*/
const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

/* -----------------------------------------------------------------------------
 *  Auth (Expo/RN friendly): initializeAuth() first, fall back to getAuth()
 *  - No explicit persistence passed => defaults to in-memory (safe in Expo Go)
 * ---------------------------------------------------------------------------*/
let authInstance: Auth;
try {
  authInstance = initializeAuth(app);
  console.log("[Auth] Initialized with default (in-memory) persistence");
} catch (e: any) {
  const msg = e?.message || String(e);
  if (msg.includes("already exists") || msg.includes("already been initialized")) {
    authInstance = getAuth(app);
    console.log("[Auth] Reusing existing Auth instance");
  } else {
    throw e;
  }
}
export const auth: Auth = authInstance;

/* -----------------------------------------------------------------------------
 *  Firestore
 * ---------------------------------------------------------------------------*/
export const db: Firestore = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

/* -----------------------------------------------------------------------------
 *  Storage (bound to Console bucket)
 * ---------------------------------------------------------------------------*/
export const storage = getStorage(app, "gs://wardrobe-savvy.firebasestorage.app");

/* -----------------------------------------------------------------------------
 *  Emulators in development
 * ---------------------------------------------------------------------------*/
if (USE_EMULATOR) {
  const HOST =
    process.env.EXPO_PUBLIC_EMULATOR_HOST ||
    (Platform.OS === "ios" ? "localhost" : "10.0.2.2");

  const FS_PORT = Number(process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080);
  const ST_PORT = Number(process.env.EXPO_PUBLIC_STORAGE_EMULATOR_PORT || 9199);
  const AU_PORT = Number(process.env.EXPO_PUBLIC_AUTH_EMULATOR_PORT || 9099);

  try {
    connectFirestoreEmulator(db, HOST, FS_PORT);
  } catch (e) {
    console.warn("[Firebase] Firestore emulator connect skipped/failed:", e);
  }

  try {
    connectStorageEmulator(storage, HOST, ST_PORT);
  } catch (e) {
    console.warn("[Firebase] Storage emulator connect skipped/failed:", e);
  }

  try {
    connectAuthEmulator(auth, `http://${HOST}:${AU_PORT}`, { disableWarnings: true });
  } catch (e) {
    console.warn("[Firebase] Auth emulator connect skipped/failed:", e);
  }

  console.log("[Firebase] Connected to emulators", { HOST, FS_PORT, ST_PORT, AU_PORT });
}

/* -----------------------------------------------------------------------------
 *  Debug logs (remove when stable)
 * ---------------------------------------------------------------------------*/
setTimeout(() => {
  console.log("[BOOT] EXPO_PUBLIC_ENV =", RUNTIME_ENV);
  console.log("[BOOT] Firebase projectId =", app.options.projectId);
  console.log("[BOOT] Using emulators =", USE_EMULATOR);
  console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
}, 800);

/* =============================================================================
 *  Guest Mode + Seamless Upgrade helpers
 * =============================================================================*/

/** Account type stored on users/{uid} */
export type AccountType = "guest" | "full";

/** Shape of users/{uid} baseline doc */
export interface UserProfileDoc {
  accountType: AccountType;
  createdAt: any;
  updatedAt: any;
  skinTone?: string | null;
  bodyType?: string | null;
}

/** Convenience ref builder for users/{uid} */
export const userDocRef = (uid: string) => doc(db, "users", uid);

/**
 * Ensure a baseline user document exists.
 * - If not exists: create with accountType based on u.isAnonymous.
 * - If exists: do not overwrite user choices; only backfill accountType if missing.
 */
export async function ensureUserDoc(u: User): Promise<void> {
  const ref = userDocRef(u.uid);
  const snap = await getDoc(ref);
  const now = serverTimestamp();

  if (!snap.exists()) {
    const payload: UserProfileDoc = {
      accountType: u.isAnonymous ? "guest" : "full",
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, payload, { merge: true });
  } else {
    const data = snap.data() as Partial<UserProfileDoc>;
    if (!data.accountType) {
      await setDoc(
        ref,
        { accountType: u.isAnonymous ? "guest" : "full", updatedAt: now },
        { merge: true }
      );
    }
  }
}

/**
 * Anonymous sign-in flow.
 * Returns the signed-in anonymous User (UID is your stable key for local data).
 */
export async function signInAsGuest(): Promise<User> {
  const cred = await signInAnonymously(auth);
  const u = cred.user;
  await ensureUserDoc(u);
  return u;
}

/**
 * Link current anonymous session with Email/Password (seamless upgrade).
 * Keeps the SAME UID when linking succeeds.
 */
export async function linkWithEmailPassword(email: string, password: string): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const credential = EmailAuthProvider.credential(email, password);
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(userDocRef(user.uid), { accountType: "full", updatedAt: serverTimestamp() }, { merge: true });
  return user;
}

/**
 * Link with Apple (seamless upgrade).
 * - Pass Apple ID token (and rawNonce if you generated one during the Apple flow).
 */
export async function linkWithApple(idToken: string, rawNonce: string): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const provider = new OAuthProvider("apple.com");
  const credential = provider.credential({ idToken, rawNonce });
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(userDocRef(user.uid), { accountType: "full", updatedAt: serverTimestamp() }, { merge: true });
  return user;
}

/**
 * Link with Google (seamless upgrade).
 * - Provide Google ID token (and optional accessToken) from your Expo Google auth flow.
 */
export async function linkWithGoogle(idToken: string, accessToken?: string): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const credential = GoogleAuthProvider.credential(idToken, accessToken);
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(userDocRef(user.uid), { accountType: "full", updatedAt: serverTimestamp() }, { merge: true });
  return user;
}

/**
 * Generic upgrade dispatcher if you already built an AuthCredential elsewhere.
 */
export async function upgradeCurrentUserWithCredential(credential: AuthCredential): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(userDocRef(user.uid), { accountType: "full", updatedAt: serverTimestamp() }, { merge: true });
  return user;
}

/**
 * Optional: simple auth state listener wrapper.
 */
export function listenToAuthState(cb: (u: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

/* -----------------------------------------------------------------------------
 *  (Optional) Example: batched write utility (kept for future migrations)
 * ---------------------------------------------------------------------------*/
export async function runBatchedWrite<T>(
  dbArg: Firestore,
  rows: T[],
  writer: (batch: ReturnType<typeof writeBatch>, row: T) => void
) {
  const BATCH_LIMIT = 400; // under hard cap 500, keep headroom
  for (let i = 0; i < rows.length; i += BATCH_LIMIT) {
    const slice = rows.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(dbArg);
    slice.forEach((r) => writer(batch, r));
    await batch.commit();
  }
}

export default app;
