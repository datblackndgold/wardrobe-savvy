// src/firebase.ts
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth'; // keep this per your project choice
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: 'AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU',
  authDomain: 'wardrobe-savvy.firebaseapp.com',
  projectId: 'wardrobe-savvy',
  storageBucket: 'wardrobe-savvy.appspot.com', // ✅ fixed
  messagingSenderId: '259921065417',
  appId: '1:259921065417:web:7ad3d6b6372a5a3288a418',
};

// Initialize only if not already initialized
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Export core services (singletons)
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Optional: quick sanity log (shows once)
if (__DEV__) {
  // @ts-ignore
  console.log('[Firebase] projectId:', app?.options?.projectId);
}

export default app;
