import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../../firebase.ts";
import { useAuth } from "../../context/AuthContext.tsx";
import { normalizeWardrobeItem } from "../../utils/wardrobeCatalog.ts";
import { emptyStudioData, STUDIO_COLLECTIONS, type StudioData } from "./model.ts";
import type { WardrobeItem } from "../../types/types.ts";

type StudioContextValue = StudioData & { items: WardrobeItem[]; loading: boolean; offline: boolean; error: string | null; retry: () => void };
const StudioContext = createContext<StudioContextValue | null>(null);
export function StudioProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid;
  const [state, setState] = useState<{ uid?: string; data: StudioData }>({ data: emptyStudioData() });
  const [loading, setLoading] = useState(true);
  const [cacheReady, setCacheReady] = useState(false);
  const [canPersist, setCanPersist] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => NetInfo.addEventListener((network) => {
    setOffline(network.isConnected === false || network.isInternetReachable === false);
  }), []);
  useEffect(() => {
    let active = true;
    const received = new Set<string>();
    const finished = new Set<string>();
    const restored = new Set<string>();
    let cacheReadDone = false;
    const errors = new Set<string>();
    setState({ uid, data: emptyStudioData() });
    setLoading(!!uid);
    setCacheReady(false);
    setCanPersist(false);
    setError(null);
    if (!uid) return;
    const key = `wardrobe-studio:v1:${uid}`;
    AsyncStorage.getItem(key).then((raw) => {
      if (!active || !raw) return;
      const saved = JSON.parse(raw);
      if (saved.uid !== uid || !saved.data) return;
      for (const name of STUDIO_COLLECTIONS) {
        if (!received.has(name) && Array.isArray(saved.data[name])) restored.add(name);
      }
      setCanPersist(true);
      setState((previous) => {
        const data = { ...previous.data };
        for (const name of STUDIO_COLLECTIONS) {
          if (!received.has(name) && Array.isArray(saved.data[name])) {
            data[name] = saved.data[name].filter((row: unknown) => !!row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string");
          }
        }
        return { uid, data };
      });
      setLoading(false);
    }).catch(() => { /* Live data remains available if a local cache is corrupt. */ }).finally(() => {
      if (!active) return;
      cacheReadDone = true;
      setCacheReady(true);
      if (finished.size === STUDIO_COLLECTIONS.length) setLoading(false);
    });
    const unsubs = STUDIO_COLLECTIONS.map((name) => onSnapshot(collection(db, "users", uid, name), { includeMetadataChanges: true }, (snapshot) => {
      if (!active) return;
      finished.add(name);
      errors.delete(name);
      const rows = snapshot.docs.map((document) => ({ ...document.data(), id: document.id }));
      if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
        received.add(name);
        setCanPersist(true);
        setState((previous) => ({ uid, data: { ...previous.data, [name]: rows } }));
      } else if (!snapshot.metadata.hasPendingWrites && rows.length && !received.has(name) && !restored.has(name)) {
        setState((previous) => ({ uid, data: { ...previous.data, [name]: rows } }));
      }
      setError(errors.size ? "Some changes couldn't sync. Your saved data is still available." : null);
      if (cacheReadDone && finished.size === STUDIO_COLLECTIONS.length) setLoading(false);
    }, () => {
      if (!active) return;
      finished.add(name);
      errors.add(name);
      setError("Some changes couldn't sync. Your saved data is still available.");
      if (cacheReadDone && finished.size === STUDIO_COLLECTIONS.length) setLoading(false);
    }));
    return () => { active = false; unsubs.forEach((unsubscribe) => unsubscribe()); };
  }, [uid, retryCount]);
  useEffect(() => {
    if (!uid || state.uid !== uid || loading || !cacheReady || !canPersist) return;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(`wardrobe-studio:v1:${uid}`, JSON.stringify(state)).catch(() => {
        setError("Couldn't save an offline copy. Your synced data is still available.");
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [uid, state, loading, cacheReady, canPersist]);
  const value = useMemo(() => {
    const data = state.uid === uid ? state.data : emptyStudioData();
    return { ...data, items: data.wardrobeItems.map((item) => normalizeWardrobeItem(item.id, item)),
      loading: state.uid !== uid || loading, offline, error, retry: () => setRetryCount((count) => count + 1) };
  }, [state, uid, loading, offline, error]);
  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}
export function useStudio() {
  const value = useContext(StudioContext);
  if (!value) throw new Error("StudioProvider is required.");
  return value;
}
