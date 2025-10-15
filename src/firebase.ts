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

/** ============================================================================
 *  Runtime flags
 * ============================================================================ */
const RUNTIME_ENV = String(process.env.EXPO_PUBLIC_ENV || "").toLowerCase(); // 'development' | 'preview' | 'production'
const USE_EMULATOR = RUNTIME_ENV === "development";

/** ============================================================================
 *  Firebase config (bucket: gs://wardrobe-savvy.firebasestorage.app)
 * ============================================================================ */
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

/** ============================================================================
 *  Load RN auth persistence helper without breaking Metro
 *  - Avoids static import of "firebase/auth/react-native"
 * ============================================================================ */
function loadReactNativePersistence():
  | ((storage: typeof AsyncStorage) => import("firebase/auth").Persistence)
  | null {
  try {
    // Use eval to keep Metro from trying to statically resolve the subpath.
    const req = eval("require") as NodeRequire;
    const mod = req("firebase/auth/react-native");
    return typeof mod?.getReactNativePersistence === "function"
      ? mod.getReactNativePersistence
      : null;
  } catch {
    return null;
  }
}

/** ============================================================================
 *  Auth initialization
 *  - Web: default getAuth
 *  - Native: initializeAuth with AsyncStorage persistence when available
 *    Guarded so Fast Refresh reuses existing instance.
 * ============================================================================ */
let authInstance: Auth;

try {
  if (Platform.OS === "web") {
    authInstance = getAuth(app);
    console.log("[Auth] Web environment detected; using default web auth");
  } else {
    const getRNPersistence = loadReactNativePersistence();
    if (getRNPersistence) {
      authInstance = initializeAuth(app, {
        persistence: getRNPersistence(AsyncStorage),
      });
      console.log("[Auth] Initialized with React-Native persistence (AsyncStorage)");
    } else {
      authInstance = initializeAuth(app);
      console.warn(
        "[Auth] RN persistence helper not found. Using in-memory persistence. " +
          "Install/verify '@react-native-async-storage/async-storage' and Firebase RN helper."
      );
    }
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

/** ============================================================================
 *  Firestore
 *  - Long polling helps on some networks/emulators
 * ============================================================================ */
export const db: Firestore = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

/** ============================================================================
 *  Storage (bound to Console bucket)
 * ============================================================================ */
export const storage = getStorage(app, "gs://wardrobe-savvy.firebasestorage.app");

/** ============================================================================
 *  Emulators (development only). Call AFTER Auth is initialized.
 *  Guard connects so Fast Refresh doesn't throw.
 * ============================================================================ */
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

/** Debug logs (remove when stable) */
setTimeout(() => {
  console.log("[BOOT] EXPO_PUBLIC_ENV =", RUNTIME_ENV);
  console.log("[BOOT] Firebase projectId =", app.options.projectId);
  console.log("[BOOT] Using emulators =", USE_EMULATOR);
  console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
}, 800);

/** ============================================================================
 *  Guest Mode + Seamless Upgrade helpers
 * ============================================================================ */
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

/** Anonymous sign-in (Guest Mode) */
export async function signInAsGuest(): Promise<User> {
  const cred = await signInAnonymously(auth);
  const u = cred.user;
  await ensureUserDoc(u);
  return u;
}

/** Link current (usually anonymous) user with email/password */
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

/** Link current (usually anonymous) user with Apple */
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

/** Link current (usually anonymous) user with Google */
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

/** Direct Google sign-in (non-link flow) from expo-auth-session tokens */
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

/** Generic upgrade with an AuthCredential (kept for flexibility) */
export async function upgradeCurrentUserWithCredential(credential: AuthCredential): Promise<User> {
  if (!auth.currentUser) throw new Error("No current user.");
  const { user } = await linkWithCredential(auth.currentUser, credential);
  await setDoc(
    userDocRef(user.uid),
    { accountType: "full", updatedAt: serverTimestamp() },
    { merge: true }
  );
  return user;
}

/** Auth listener passthrough */
export function listenToAuthState(cb: (u: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

/** Batched Firestore writes helper */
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

/** ============================================================================
 *  Saved Outfits 2.0 — optional helper types & refs
 *  (kept here for convenient imports across the app)
 * ============================================================================ */

// Minimal item and saved-outfit doc shapes (keep in sync with saveOutfit.ts)
export type SavedOutfitItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  confidence?: number; // 0..100 or 0..1 (UI normalizes)
};

export type Season = "all" | "spring" | "summer" | "fall" | "winter";

export type SavedOutfitDoc = {
  name: string;
  tags: string[];
  season: Season;
  items: SavedOutfitItem[];
  confidence: number;       // normalized to 0..100 in saveOutfit.ts
  createdAt: Timestamp;     // for server-side sorting
  createdAtISO?: string;    // optional client mirror
  hash: string;             // duplicate-prevention fingerprint
  schemaVersion: number;    // 2
};

// Convenience refs for saved outfits
export const savedOutfitsCollectionRef = (uid: string) =>
  collection(db, "users", uid, "savedOutfits");

export const savedOutfitDocRef = (uid: string, outfitId: string) =>
  doc(db, "users", uid, "savedOutfits", outfitId);

/** ============================================================================
 *  Wardrobe Items — convenience refs/types (used by Budget Tracker CPW)
 * ============================================================================ */
export type WardrobeItemDoc = {
  id?: string;
  name?: string;
  category?: string;
  color?: string;
  imageUrl?: string;
  wearCount?: number; // used for CPW
};

export const wardrobeItemDocRef = (itemId: string) => doc(db, "wardrobeItems", itemId);

/** ============================================================================
 *  Budget Tracker — types & convenience refs
 *  users/{uid}/purchases/{purchaseId}
 * ============================================================================ */
export type PurchaseDoc = {
  itemId: string;               // wardrobeItems doc id
  itemRefPath: string;          // e.g. "wardrobeItems/<id>"
  priceCents: number;           // store as integer cents
  currency: string;             // e.g. "USD"
  store?: string;
  purchaseDate: Timestamp;
  notes?: string;
  category?: string;            // denormalized from item when saved
  createdAt?: FieldValue | Timestamp;
  updatedAt?: FieldValue | Timestamp;
};

export const purchasesCollectionRef = (uid: string) =>
  collection(db, "users", uid, "purchases");

export const purchaseDocRef = (uid: string, purchaseId: string) =>
  doc(db, "users", uid, "purchases", purchaseId);

export default app;
