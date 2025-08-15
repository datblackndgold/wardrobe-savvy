// src/firebase.ts
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { Platform } from 'react-native';

const RUNTIME_ENV = String(process.env.EXPO_PUBLIC_ENV || '').toLowerCase(); // 'development' | 'preview' | 'production'
const USE_EMULATOR = RUNTIME_ENV === 'development'; // adjust if you prefer a manual flag

const firebaseConfig = {
  apiKey: 'AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU',
  authDomain: 'wardrobe-savvy.firebaseapp.com',
  projectId: 'wardrobe-savvy',
  storageBucket: 'wardrobe-savvy.appspot.com',
  messagingSenderId: '259921065417',
  appId: '1:259921065417:web:7ad3d6b6372a5a3288a418',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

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

// debug (remove later)
setTimeout(() => {
  console.log('[BOOT] EXPO_PUBLIC_ENV =', RUNTIME_ENV);
  console.log('[BOOT] Firebase projectId =', app.options.projectId);
  console.log('[BOOT] Using emulators =', USE_EMULATOR);
  console.log('[BOOT] currentUser at boot =', auth.currentUser?.uid || 'null');
}, 1000);

export default app;
