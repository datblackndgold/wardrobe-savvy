// src/firebase.ts
import { initializeApp, getApp, getApps } from "firebase/app";
import {
  initializeAuth,
  getAuth,
  connectAuthEmulator,
  type Auth,
} from "firebase/auth";
import {
  initializeFirestore,
  connectFirestoreEmulator,
} from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";
import { Platform } from "react-native";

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

// ---------- Single app instance ----------
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// ---------- Auth (no RN persistence import; safe in Expo Go) ----------
let authInstance: Auth;
try {
  // initializeAuth is recommended for RN; without a persistence option it uses in-memory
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
export const auth = authInstance;

// ---------- Firestore ----------
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

// ---------- Storage (bound to Console bucket) ----------
export const storage = getStorage(app, "gs://wardrobe-savvy.firebasestorage.app");

// ---------- Emulators in development ----------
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

// ---------- Debug logs (remove when stable) ----------
setTimeout(() => {
  console.log("[BOOT] EXPO_PUBLIC_ENV =", RUNTIME_ENV);
  console.log("[BOOT] Firebase projectId =", app.options.projectId);
  console.log("[BOOT] Using emulators =", USE_EMULATOR);
  console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
}, 800);

export default app;
