import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";

type UserDoc = {
  displayName?: string;
  photoURL?: string;
  xp?: number;
  level?: number;
  nextLevelXp?: number;
  streakCount?: number;
  badges?: Record<string, { earnedAt: any; tier?: number }>;
};

type Counters = {
  itemsAdded?: number;
  outfitsSaved?: number;
  feedbackGiven?: number;
  tipsRequested?: number;
};

export function useProfile(uid?: string | null) {
  const [user, setUser] = useState<UserDoc | null>(null);
  const [counters, setCounters] = useState<Counters | null>(null);

  useEffect(() => {
    if (!uid) return;
    const unsubUser = onSnapshot(doc(db, "users", uid), (s) => setUser(s.data() as UserDoc ?? null));
    const unsubCounters = onSnapshot(doc(db, "users", uid, "stats", "counters"), (s) =>
      setCounters((s.data() as Counters) ?? null),
    );
    return () => { unsubUser?.(); unsubCounters?.(); };
  }, [uid]);

  const progress = useMemo(() => {
    const xp = user?.xp ?? 0;
    const next = user?.nextLevelXp ?? 100;
    const level = user?.level ?? 1;
    return {
      level,
      xp,
      nextLevelXp: next,
      ratio: Math.min(1, xp / next),
      streak: user?.streakCount ?? 0,
    };
  }, [user]);

  return { user, counters, progress };
}
