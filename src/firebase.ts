import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth/cordova';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: 'AIzaSyBhNl-9eAIZKQhKiqLpD3f7foBlxR8LQCU',
  authDomain: 'wardrobe-savvy.firebaseapp.com',
  projectId: 'wardrobe-savvy',
  storageBucket: "wardrobe-savvy.firebasestorage.app",
  messagingSenderId: '259921065417',
  appId: '1:259921065417:web:7ad3d6b6372a5a3288a418'
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
