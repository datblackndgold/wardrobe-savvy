// src/utils/ensureProfile.ts
import {
  getFunctions,
  httpsCallable,
  connectFunctionsEmulator,
} from "firebase/functions";
import { getAuth } from "firebase/auth";
import { Platform } from "react-native";
import app from "../firebase.ts";

/**
 * Callable: ensureProfile
 * Server (v2) requires auth; creates users/{uid}/profile if missing.
 * Returns: { created: boolean }
 */

const REGION = "us-central1";
const functions = getFunctions(app, REGION);

/** Optional emulator support (Expo + simulators/devices). */
const USE_EMU = process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === "true";
/**
 * iOS simulator can use 127.0.0.1; Android emulator needs 10.0.2.2.
 * If you're testing on a real device, prefer setting EXPO_PUBLIC_EMULATOR_HOST to your LAN IP.
 */
const EMULATOR_HOST =
  process.env.EXPO_PUBLIC_EMULATOR_HOST ||
  (Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1");

let emuConnected = false;
if (typeof __DEV__ !== "undefined" && __DEV__ && USE_EMU && !emuConnected) {
  try {
    connectFunctionsEmulator(functions, EMULATOR_HOST, 5001);
    // eslint-disable-next-line no-console
    console.log(
      `[ensureProfile] Connected to Functions emulator at http://${EMULATOR_HOST}:5001`
    );
    emuConnected = true;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[ensureProfile] Emulator connection failed:", e);
  }
}

type EnsureProfileRes = { created: boolean };

const callable = httpsCallable<Record<string, never>, EnsureProfileRes>(
  functions,
  "ensureProfile"
);

/**
 * Ensures users/{uid}/profile exists on the server.
 * Safe no-op if no current user (returns { created: false }).
 */
export async function ensureProfile(): Promise<EnsureProfileRes> {
  const auth = getAuth(app);
  const uid = auth.currentUser?.uid;
  if (!uid) return { created: false };

  try {
    const { data } = await callable({});
    return data ?? { created: false };
  } catch (err: any) {
    // Swallow common unauthenticated errors gracefully; rethrow others for caller to handle/log
    if (err?.code === "functions/unauthenticated") return { created: false };
    console.warn("[ensureProfile] callable failed:", err?.message ?? err);
    throw err;
  }
}
