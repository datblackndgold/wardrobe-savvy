// src/firebase.ts
import { initializeApp, getApp, getApps, type FirebaseApp } from "firebase/app";
import {
  initializeAuth,
  getAuth,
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
// RN helper (typings don’t expose it cleanly)
import * as AuthNS from "firebase/auth";

import {
  getFirestore,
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

import { getStorage } from "firebase/storage";

import {
  getFunctions,
  connectFunctionsEmulator,
  type Functions,
} from "firebase/functions";

import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

/* =============================================================================
 * Firebase config – DIRECT from console
 * ========================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU",
  authDomain: "wardrobe-savvy.firebaseapp.com",
  projectId: "wardrobe-savvy",
  storageBucket: "wardrobe-savvy.firebasestorage.app",
  messagingSenderId: "259921065417",
  appId: "1:259921065417:web:7ad3d6b6372a5a3288a418",
  measurementId: "G-YZS55RJZGE",
};

/** Single app instance */
const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

/* =============================================================================
 * Auth (React Native-safe)
 * ========================================================================== */
const getRNPersistence: undefined | ((storage: any) => any) =
  (AuthNS as any)?.getReactNativePersistence;

const authInitOptions =
  Platform.OS !== "web" && typeof getRNPersistence === "function"
    ? { persistence: getRNPersistence(AsyncStorage) }
    : undefined;

let authInstance: Auth;

try {
  if (authInitOptions) {
    authInstance = initializeAuth(app, authInitOptions);
    console.log("[Auth] Initialized with RN persistence (AsyncStorage)");
  } else if (Platform.OS === "web") {
    authInstance = getAuth(app);
    console.log("[Auth] Web: using default browser persistence");
  } else {
    authInstance = initializeAuth(app);
    console.warn("[Auth] RN: using in-memory persistence");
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

/* =============================================================================
 * Firestore, Storage, Functions
 * ========================================================================== */
export const db: Firestore = getFirestore(app);

// Bind Storage to the default bucket from firebaseConfig.storageBucket
export const storage = getStorage(app);

// ✅ Functions (your region)
export const functions: Functions = getFunctions(app, "us-central1");

/* =============================================================================
 * Optional: Functions emulator (safe; only if env flag is true)
 *
 * Set this in Expo:
 * EXPO_PUBLIC_USE_FIREBASE_EMULATORS=true
 * EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST=localhost
 * EXPO_PUBLIC_FUNCTIONS_EMULATOR_PORT=5001
 * ========================================================================== */
const USE_EMULATORS =
  String(process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS || "").toLowerCase() === "true";

if (__DEV__ && USE_EMULATORS) {
  // Android emulator uses 10.0.2.2 to reach your host machine
  const defaultHost = Platform.OS === "android" ? "10.0.2.2" : "localhost";
  const host = String(process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_HOST || defaultHost);
  const port = Number(process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_PORT || 5001);

  try {
    connectFunctionsEmulator(functions, host, port);
    console.log(`[Emulator] Functions connected: http://${host}:${port}`);
  } catch (e) {
    console.warn("[Emulator] Functions emulator connect skipped/failed:", e);
  }
}

setTimeout(() => {
  console.log("[BOOT] projectId =", app.options.projectId);
  console.log("[BOOT] storageBucket =", app.options.storageBucket);
  console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
}, 800);

/* =============================================================================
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

/* =============================================================================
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

/* =============================================================================
 * Virtual Try-On — types & refs (UPDATED to schema v2)
 * ========================================================================== */
export type TryOnTransform = {
  x: number;
  y: number;
  scale: number;
  rotation: number; // degrees
  opacity: number; // 0..1
};

export type TryOnItemSnapshot = {
  id: string;
  imageUrl: string;
  category?: string;
  color?: string;
  confidence?: number;
  transform: TryOnTransform;
};

export type TryOnDoc = {
  createdAt: FieldValue | Timestamp;
  basePhotoUrl?: string | null;
  compositeUrl?: string | null;
  mood?: string | null;
  note?: string | null;
  items: TryOnItemSnapshot[];
  platform?: string;
  schemaVersion: number; // expect 2
};

export const tryOnsCollectionRef = (uid: string) =>
  collection(db, "users", uid, "tryOns");

export const tryOnDocRef = (uid: string, tryOnId: string) =>
  doc(db, "users", uid, "tryOns", tryOnId);

/* =============================================================================
 * Outfit Calendar — types & refs
 * ========================================================================== */
export type CalendarSource = "tryon" | "suggestion" | "savedOutfit" | "manual";

export type OutfitCalendarDoc = {
  createdAt: FieldValue | Timestamp;
  dateKey: string; // YYYY-MM-DD
  startAt: Timestamp;
  mood: string;
  items: TryOnItemSnapshot[];
  tryOnCompositeUrl?: string | null;
  note?: string;

  source: CalendarSource;
  tryOnId?: string | null;
  savedOutfitId?: string | null;

  schemaVersion: number;
};

export const outfitCalendarCollectionRef = (uid: string) =>
  collection(db, "users", uid, "outfitCalendar");

export const outfitCalendarDocRef = (uid: string, entryId: string) =>
  doc(db, "users", uid, "outfitCalendar", entryId);

/* =============================================================================
 * Wardrobe Items — refs/types (UPDATED for try-on cutouts)
 * ========================================================================== */
export type WardrobeItemDoc = {
  id?: string;
  name?: string;
  category?: string;
  color?: string;

  // original uploaded image
  imageUrl?: string;

  // ✅ NEW: transparent cutout for try-on overlays
  tryOnPngUrl?: string;
  tryOnPngPath?: string;
  tryOnPngProvider?: "removebg" | "other";
  tryOnPngUpdatedAt?: Timestamp | FieldValue;

  wearCount?: number;
};

// ✅ REAL schema helpers (your app uses users/{uid}/wardrobeItems)
export const wardrobeItemsCollectionRef = (uid: string) =>
  collection(db, "users", uid, "wardrobeItems");

export const wardrobeItemUserDocRef = (uid: string, itemId: string) =>
  doc(db, "users", uid, "wardrobeItems", itemId);

// Legacy helper (old collection)
export const wardrobeItemDocRef = (itemId: string) => doc(db, "wardrobeItems", itemId);

/* =============================================================================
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
