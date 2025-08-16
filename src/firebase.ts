// src/firebase.ts
import { initializeApp, getApp, getApps } from 'firebase/app';
import { initializeAuth, getAuth } from 'firebase/auth';
import { getReactNativePersistence } from 'firebase/auth/react-native'; // RN entrypoint
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const RUNTIME_ENV = String(process.env.EXPO_PUBLIC_ENV || '').toLowerCase(); // 'development' | 'preview' | 'production'
const USE_EMULATOR = RUNTIME_ENV === 'development';

const firebaseConfig = {
  apiKey: 'AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU',
  authDomain: 'wardrobe-savvy.firebaseapp.com',
  projectId: 'wardrobe-savvy',
  storageBucket: 'wardrobe-savvy.appspot.com',
  messagingSenderId: '259921065417',
  appId: '1:259921065417:web:7ad3d6b6372a5a3288a418',
};

// ---------- Single app instance ----------
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// ---------- Auth with AsyncStorage persistence (FAIL LOUDLY on misconfig) ----------
let authInstance = ((): ReturnType<typeof getAuth> => {
  try {
    if (!AsyncStorage) {
      throw new Error('AsyncStorage module is missing');
    }
    const persistence = getReactNativePersistence(AsyncStorage);
    // initializeAuth MUST run before any getAuth(app) calls in your app
    return initializeAuth(app, { persistence });
  } catch (e: any) {
    const msg = e?.message || String(e);

    // Allow hot-reload reuse if Auth was already initialized elsewhere
    if (
      msg.includes('already exists') ||
      msg.includes('has already been initialized')
    ) {
      return getAuth(app);
    }

    // Otherwise, crash loudly so you don’t ship a broken build
    throw new Error(
      `[AuthInit] Failed to initialize RN persistence: ${msg}\n` +
        `• Ensure '@react-native-async-storage/async-storage' is installed\n` +
        `• Ensure you're running a *development client* (not Expo Go)\n` +
        `• Rebuild & reinstall the dev client after adding native modules`
    );
  }
})();

export const auth = authInstance;
export const db = getFirestore(app);
export const storage = getStorage(app);

// ---------- Optional: connect to emulators in development ----------
if (USE_EMULATOR) {
  const HOST =
    process.env.EXPO_PUBLIC_EMULATOR_HOST ||
    (Platform.OS === 'ios' ? 'localhost' : '10.0.2.2');
  const FS_PORT = Number(process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080);
  const ST_PORT = Number(process.env.EXPO_PUBLIC_STORAGE_EMULATOR_PORT || 9199);

  try {
    connectFirestoreEmulator(db, HOST, FS_PORT);
    connectStorageEmulator(storage, HOST, ST_PORT);
    console.log('[Firebase] Connected to emulators', { HOST, FS_PORT, ST_PORT });
  } catch (e) {
    console.warn('[Firebase] Emulator connect skipped/failed:', e);
  }
}

// ---------- Debug logs (remove when stable) ----------
setTimeout(() => {
  console.log('[BOOT] EXPO_PUBLIC_ENV =', RUNTIME_ENV);
  console.log('[BOOT] Firebase projectId =', app.options.projectId);
  console.log('[BOOT] Using emulators =', USE_EMULATOR);
  console.log('[BOOT] currentUser at boot =', auth.currentUser?.uid || 'null');
}, 800);

export default app;
