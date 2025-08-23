// src/firebase.ts
import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  initializeAuth,
  getAuth,
  connectAuthEmulator,
  type Persistence,
} from 'firebase/auth';
import {
  initializeFirestore,
  connectFirestoreEmulator,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { Platform } from 'react-native';

const RUNTIME_ENV = String(process.env.EXPO_PUBLIC_ENV || '').toLowerCase(); // 'development' | 'preview' | 'production'
const USE_EMULATOR = RUNTIME_ENV === 'development';

/**
 * IMPORTANT:
 * Console shows your bucket = gs://wardrobe-savvy.firebasestorage.app
 * So storageBucket MUST be wardrobe-savvy.firebasestorage.app
 */
const firebaseConfig = {
  apiKey: 'AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU',
  authDomain: 'wardrobe-savvy.firebaseapp.com',
  projectId: 'wardrobe-savvy',
  storageBucket: 'wardrobe-savvy.firebasestorage.app', // ✅ match Console exactly
  messagingSenderId: '259921065417',
  appId: '1:259921065417:web:7ad3d6b6372a5a3288a418',
};

// ---------- Single app instance ----------
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// ---------- Auth with AsyncStorage persistence (RN-safe, fail-loud) ----------
let authInstance: ReturnType<typeof getAuth>;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { default: AsyncStorage } = require('@react-native-async-storage/async-storage');

  let getReactNativePersistence: (storage: unknown) => Persistence;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    ({ getReactNativePersistence } = require('firebase/auth/react-native'));
  } catch {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    ({ getReactNativePersistence } = require('@firebase/auth/dist/rn/index'));
  }

  if (!AsyncStorage || !getReactNativePersistence) {
    throw new Error('Missing AsyncStorage or getReactNativePersistence');
  }

  authInstance = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
  console.log('[Auth] Using React-Native AsyncStorage persistence');
} catch (e: any) {
  const msg = e?.message || String(e);
  if (msg.includes('already exists') || msg.includes('already been initialized')) {
    authInstance = getAuth(app);
  } else {
    throw new Error(
      `[AuthInit] Could not initialize RN persistence: ${msg}
• Ensure '@react-native-async-storage/async-storage@1.24.0' is installed
• Ensure 'firebase@^11' is installed
• Use a Development Client (Expo Go won't work for native Auth)
• Rebuild & reinstall the dev client after native changes`
    );
  }
}
export const auth = authInstance;

// ---------- Firestore (RN networking friendly) ----------
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

// ---------- Storage ----------
// Bind Storage explicitly to the same bucket you see in Console.
export const storage = getStorage(app, 'gs://wardrobe-savvy.firebasestorage.app'); // ✅

// ---------- Emulators in development ----------
if (USE_EMULATOR) {
  const HOST =
    process.env.EXPO_PUBLIC_EMULATOR_HOST ||
    (Platform.OS === 'ios' ? 'localhost' : '10.0.2.2');

  const FS_PORT = Number(process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080);
  const ST_PORT = Number(process.env.EXPO_PUBLIC_STORAGE_EMULATOR_PORT || 9199);
  const AU_PORT = Number(process.env.EXPO_PUBLIC_AUTH_EMULATOR_PORT || 9099);

  try {
    connectFirestoreEmulator(db, HOST, FS_PORT);
  } catch (e) {
    console.warn('[Firebase] Firestore emulator connect skipped/failed:', e);
  }

  try {
    connectStorageEmulator(storage, HOST, ST_PORT);
  } catch (e) {
    console.warn('[Firebase] Storage emulator connect skipped/failed:', e);
  }

  try {
    connectAuthEmulator(auth, `http://${HOST}:${AU_PORT}`, { disableWarnings: true });
  } catch (e) {
    console.warn('[Firebase] Auth emulator connect skipped/failed:', e);
  }

  console.log('[Firebase] Connected to emulators', { HOST, FS_PORT, ST_PORT, AU_PORT });
}

// ---------- Debug logs (remove when stable) ----------
setTimeout(() => {
  console.log('[BOOT] EXPO_PUBLIC_ENV =', RUNTIME_ENV);
  console.log('[BOOT] Firebase projectId =', app.options.projectId);
  console.log('[BOOT] Using emulators =', USE_EMULATOR);
  console.log('[BOOT] currentUser at boot =', auth.currentUser?.uid || 'null');
}, 800);

export default app;
