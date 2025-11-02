// src/firebase.ts
import { initializeApp, getApp, getApps, type FirebaseApp } from "firebase/app";
import {
  initializeAuth,
  getAuth,
  connectAuthEmulator,
  signInAnonymously,
  onAuthStateChanged,
  linkWithCredential,
  signInWithCredential,
  EmailAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  type User,
  type Auth,
  type AuthCredential,
} from "firebase/auth";
// ⬇️ Pull the RN helper laxly (it exists at runtime in v11, but TS may not see it)
import * as AuthNS from "firebase/auth";

import {
  initializeFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  writeBatch,
  Timestamp,
  type Firestore,
  type FieldValue,
} from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

/* ============================================================================
 * Runtime flags
 * ========================================================================== */
const RUNTIME_ENV = String(process.env.EXPO_PUBLIC_ENV || "").toLowerCase();
const USE_EMULATOR = RUNTIME_ENV === "development";

/* ============================================================================
 * Firebase config
 * ========================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU",
  authDomain: "wardrobe-savvy.firebaseapp.com",
  projectId: "wardrobe-savvy",
  storageBucket: "wardrobe-savvy.firebasestorage.app",
  messagingSenderId: "259921065417",
  appId: "1:259921065417:web:7ad3d6b6372a5a3288a418",
};

/** Single app instance */
const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

/* ============================================================================
 * Auth initialization (RN-safe, TS-safe)
 * ========================================================================== */
// At runtime (Firebase v11 on RN/Expo), this function is present.
// TS often doesn't have it in the type defs, so we reach for it via `any`.
const getRNPersistence: undefined | ((storage: any) => any) = (AuthNS as any)
  ?.getReactNativePersistence;

// Build options only if we actually have the helper (and we’re not on web)
const authInitOptions =
  Platform.OS !== "web" && typeof getRNPersistence === "function"
    ? { persistence: getRNPersistence(AsyncStorage) }
    : undefined;

let authInstance: Auth;
try {
  if (authInitOptions) {
    authInstance = initializeAuth(app, authInitOptions);
    console.log("[Auth] Initialized with React-Native persistence (AsyncStorage)");
  } else if (Platform.OS === "web") {
    authInstance = getAuth(app);
    console.log("[Auth] Web: using default browser persistence");
  } else {
    // RN without helper -> memory persistence (Firebase will warn once)
    authInstance = initializeAuth(app);
    console.warn(
      "[Auth] RN: getReactNativePersistence not found in typings; using memory persistence."
    );
  }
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

/* ============================================================================
 * Firestore
 * ========================================================================== */
export const db: Firestore = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

/* ============================================================================
 * Storage (explicit bucket binding)
 * ========================================================================== */
export const storage = getStorage(app, "gs://wardrobe-savvy.firebasestorage.app");

/* ============================================================================
 * Emulators (development only)
 * ========================================================================== */
if (USE_EMULATOR) {
  const HOST =
    process.env.EXPO_PUBLIC_EMULATOR_HOST ||
    (Platform.OS === "ios" ? "localhost" : "10.0.2.2");

  const FS_PORT = Number(process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080);
  const ST_PORT = Number(process.env.EXPO_PUBLIC_STORAGE_EMULATOR_PORT || 9199);
  const AU_PORT = Number(process.env.EXPO_PUBLIC_AUTH_EMULATOR_PORT || 9099);

  try {
    const anyDb = db as any;
    if (!anyDb.__emu_connected__) {
      connectFirestoreEmulator(db, HOST, FS_PORT);
      anyDb.__emu_connected__ = true;
    }
  } catch (e) {
    console.warn("[Firebase] Firestore emulator connect skipped/failed:", e);
  }

  try {
    const anyStorage = storage as any;
    if (!anyStorage.__emu_connected__) {
      connectStorageEmulator(storage, HOST, ST_PORT);
      anyStorage.__emu_connected__ = true;
    }
  } catch (e) {
    console.warn("[Firebase] Storage emulator connect skipped/failed:", e);
  }

  try {
    const anyAuth = auth as any;
    if (!anyAuth.__emu_connected__) {
      connectAuthEmulator(auth, `http://${HOST}:${AU_PORT}`, { disableWarnings: true });
      anyAuth.__emu_connected__ = true;
    }
  } catch (e) {
    console.warn("[Firebase] Auth emulator connect skipped/failed:", e);
  }

  console.log("[Firebase] Connected to emulators", { HOST, FS_PORT, ST_PORT, AU_PORT });
}

/* ============================================================================
 * Debug logs (remove when stable)
 * ========================================================================== */
setTimeout(() => {
  console.log("[BOOT] EXPO_PUBLIC_ENV =", RUNTIME_ENV);
  console.log("[BOOT] Firebase projectId =", app.options.projectId);
  console.log("[BOOT] Using emulators =", USE_EMULATOR);
  console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
}, 800);

/* ============================================================================
 * Guest Mode + Seamless Upgrade helpers
 * ========================================================================== */
export type AccountType = "guest" | "full";

export interface UserProfileDoc {
  accountType: AccountType;
  createdAt: FieldValue | Timestamp;
  updatedAt: FieldValue | Timestamp;
  skinTone?: string | null;
  bodyType?: string | null;
}

export const userDocRef = (uid: string) => doc(db, "users", uid);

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

export async function signInAsGuest(): Promise<User> {
  const cred = await signInAnonymously(auth);
  const u = cred.user;
  await ensureUserDoc(u);
  return u;
}

export async function linkWithEmailPassword(email: string, password: string): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const credential = EmailAuthProvider.credential(email, password);
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(
    userDocRef(user.uid),
    { accountType: "full", updatedAt: serverTimestamp() },
    { merge: true }
  );
  return user;
}

export async function linkWithApple(idToken: string, rawNonce: string): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const provider = new OAuthProvider("apple.com");
  const credential = provider.credential({ idToken, rawNonce });
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(
    userDocRef(user.uid),
    { accountType: "full", updatedAt: serverTimestamp() },
    { merge: true }
  );
  return user;
}

export async function linkWithGoogle(idToken: string, accessToken?: string): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const credential = GoogleAuthProvider.credential(idToken, accessToken);
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(
    userDocRef(user.uid),
    { accountType: "full", updatedAt: serverTimestamp() },
    { merge: true }
  );
  return user;
}

export async function signInWithGoogleTokens(
  idToken: string | null,
  accessToken?: string | null
): Promise<User> {
  if (!idToken && !accessToken) throw new Error("Missing Google tokens.");
  const credential = GoogleAuthProvider.credential(idToken || undefined, accessToken || undefined);
  const { user } = await signInWithCredential(auth, credential);
  await ensureUserDoc(user);
  return user;
}

export async function upgradeCurrentUserWithCredential(
  credential: AuthCredential
): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(
    userDocRef(user.uid),
    { accountType: "full", updatedAt: serverTimestamp() },
    { merge: true }
  );
  return user;
}

export function listenToAuthState(cb: (u: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function runBatchedWrite<T>(
  dbArg: Firestore,
  rows: T[],
  writer: (batch: ReturnType<typeof writeBatch>, row: T) => void
) {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < rows.length; i += BATCH_LIMIT) {
    const slice = rows.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(dbArg);
    slice.forEach((r) => writer(batch, r));
    await batch.commit();
  }
}

/* ============================================================================
 * Saved Outfits 2.0 — types & refs
 * ========================================================================== */
export type SavedOutfitItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  confidence?: number;
};
export type Season = "all" | "spring" | "summer" | "fall" | "winter";
export type SavedOutfitDoc = {
  name: string;
  tags: string[];
  season: Season;
  items: SavedOutfitItem[];
  confidence: number;
  createdAt: Timestamp;
  createdAtISO?: string;
  hash: string;
  schemaVersion: number;
};

export const savedOutfitsCollectionRef = (uid: string) =>
  collection(db, "users", uid, "savedOutfits");
export const savedOutfitDocRef = (uid: string, outfitId: string) =>
  doc(db, "users", uid, "savedOutfits", outfitId);

/* ============================================================================
 * Wardrobe Items — refs/types
 * ========================================================================== */
export type WardrobeItemDoc = {
  id?: string;
  name?: string;
  category?: string;
  color?: string;
  imageUrl?: string;
  wearCount?: number;
};
export const wardrobeItemDocRef = (itemId: string) => doc(db, "wardrobeItems", itemId);

/* ============================================================================
 * Budget Tracker — refs/types
 * ========================================================================== */
export type PurchaseDoc = {
  itemId: string;
  itemRefPath: string;
  priceCents: number;
  currency: string;
  store?: string;
  purchaseDate: Timestamp;
  notes?: string;
  category?: string;
  createdAt?: FieldValue | Timestamp;
  updatedAt?: FieldValue | Timestamp;
};
export const purchasesCollectionRef = (uid: string) =>
  collection(db, "users", uid, "purchases");
export const purchaseDocRef = (uid: string, purchaseId: string) =>
  doc(db, "users", uid, "purchases", purchaseId);

export { app };
export default app;
