// src/context/UserContext.tsx
import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase.ts";

type Profile = {
  displayName?: string;
  skinTone?: string;
  bodyType?: string;
  [key: string]: any;
} | null;

type UserContextType = {
  profile: Profile;
  setProfile: (p: Profile) => void;
  refreshProfile: () => Promise<void>;
  loadingProfile: boolean;
};

const UserContext = createContext<UserContextType>({
  profile: null,
  setProfile: () => {},
  refreshProfile: async () => {},
  loadingProfile: false,
});

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<Profile>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const loadFromStorage = useCallback(async () => {
    try {
      const cached = await AsyncStorage.getItem("ws_profile");
      if (cached) setProfile(JSON.parse(cached));
    } catch {}
  }, []);

  const refreshProfile = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setLoadingProfile(true);
    try {
      const snap = await getDoc(doc(db, "users", uid));
      const data = snap.exists() ? (snap.data() as Profile) : null;
      setProfile(data);
      await AsyncStorage.setItem("ws_profile", JSON.stringify(data));
    } catch {
      // keep last good cache
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    loadFromStorage();
  }, [loadFromStorage]);

  // When auth changes, refresh once (don’t refetch on every screen)
  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (u) => {
      if (u) await refreshProfile();
      else {
        setProfile(null);
        await AsyncStorage.removeItem("ws_profile");
      }
    });
    return unsub;
  }, [refreshProfile]);

  return (
    <UserContext.Provider value={{ profile, setProfile, refreshProfile, loadingProfile }}>
      {children}
    </UserContext.Provider>
  );
};

export const useUser = () => useContext(UserContext);
