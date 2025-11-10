import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";

const db = getFirestore();

/** Events your app can award XP for. */
export type XpEvent =
  | "onboarding_done"
  | "daily_open"
  | "add_item"
  | "save_outfit"
  | "feedback_given"
  | "request_tips";

/** Per-event XP value (tune freely). */
const XP_PER_EVENT: Record<XpEvent, number> = {
  onboarding_done: 150,
  daily_open: 10,
  add_item: 15,
  save_outfit: 10,
  feedback_given: 5,
  request_tips: 2,
};

/** Max *occurrences* per day (not XP). */
const MAX_PER_DAY: Record<XpEvent, number> = {
  onboarding_done: 1,
  daily_open: 1,
  add_item: 20,
  save_outfit: 20,
  feedback_given: 40,
  request_tips: 50,
};

/** Level curve and calculator. */
const LEVEL_XP = (level: number) => 100 + level * level * 50;

export function computeLevel(xp: number) {
  let level = 1;
  let needed = LEVEL_XP(1);
  while (xp >= needed) {
    level++;
    needed += LEVEL_XP(level);
  }
  return { level, nextLevelXp: needed };
}

/** Update streak when user opens the app (server-true clock). */
function updateStreakIfDailyOpen(
  prevLastActive: Timestamp | null | undefined,
  now: Timestamp
) {
  if (!prevLastActive) return { streakInc: 1, setTo: 1 };

  const prev = prevLastActive.toDate();
  const cur = now.toDate();

  const prevYMD = prev.toISOString().slice(0, 10);
  const curYMD = cur.toISOString().slice(0, 10);

  if (prevYMD === curYMD) {
    return { streakInc: 0, setTo: undefined }; // already counted today
  }

  // Check if yesterday:
  const y = new Date(cur);
  y.setUTCDate(cur.getUTCDate() - 1);
  const yYMD = y.toISOString().slice(0, 10);

  if (prevYMD === yYMD) {
    return { streakInc: 1, setTo: undefined }; // continue streak
  }
  return { streakInc: 0, setTo: 1 }; // reset to 1
}

/** Optional per-event -> stats counter key mapping. */
const COUNTER_KEYS: Partial<Record<XpEvent, keyof Counters>> = {
  add_item: "itemsAdded",
  save_outfit: "outfitsSaved",
  feedback_given: "feedbackGiven",
  request_tips: "tipsRequested",
};

type Counters = {
  itemsAdded: number;
  outfitsSaved: number;
  feedbackGiven: number;
  tipsRequested: number;
};

function todayKeyUTC(d = new Date()) {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

/** Badge unlock helper. */
async function grantBadges(
  uid: string,
  tx: FirebaseFirestore.Transaction
) {
  const userRef = db.collection("users").doc(uid);
  const userSnap = await tx.get(userRef);
  const userData = userSnap.data() ?? {};
  const countersRef = userRef.collection("stats").doc("counters");
  const countersSnap = await tx.get(countersRef);
  const counters = (countersSnap.data() ?? {}) as Partial<Counters>;

  const badges: Record<string, any> = userData.badges ?? {};
  const unlock = (id: string, extra?: Record<string, any>) => {
    if (!badges[id]) {
      badges[id] = { earnedAt: FieldValue.serverTimestamp(), ...extra };
    }
  };

  // Base “starter” pathing (adjust to your actual docs if different)
  const profilePersona = !!userData?.persona;
  const hasEmbedding = !!userData?.embedding;

  if (userData?.createdAt && !badges["starter"]) unlock("starter");
  if (profilePersona && !badges["persona_minted"]) unlock("persona_minted");
  if (hasEmbedding && !badges["vectorized"]) unlock("vectorized");

  // Threshold badges
  const outfits = counters.outfitsSaved ?? 0;
  if (outfits >= 50) unlock("curator_t3", { tier: 3 });
  else if (outfits >= 20) unlock("curator_t2", { tier: 2 });
  else if (outfits >= 5) unlock("curator_t1", { tier: 1 });

  const items = counters.itemsAdded ?? 0;
  if (items >= 30) unlock("collector_t2", { tier: 2 });
  else if (items >= 10) unlock("collector_t1", { tier: 1 });

  const fb = counters.feedbackGiven ?? 0;
  if (fb >= 50) unlock("reviewer_t2", { tier: 2 });
  else if (fb >= 10) unlock("reviewer_t1", { tier: 1 });

  const tips = counters.tipsRequested ?? 0;
  if (tips >= 10) unlock("explorer");

  const streak = userData.streakCount ?? 0;
  if (streak >= 30) unlock("streak_30");
  else if (streak >= 7) unlock("streak_7");

  tx.update(userRef, { badges });
}

/** Main entry used by the callable. */
export async function applyAward(
  uid: string,
  event: XpEvent
) {
  const userRef = db.collection("users").doc(uid);
  const countersRef = userRef.collection("stats").doc("counters");
  const dailyRef = userRef.collection("stats").doc(`d_${todayKeyUTC()}`);

  let result: {
    xp: number;
    level: number;
    nextLevelXp: number;
    badges: Record<string, any>;
    counters: Counters;
    xpGain: number;
  } = {
    xp: 0, level: 1, nextLevelXp: LEVEL_XP(1),
    badges: {}, counters: { itemsAdded: 0, outfitsSaved: 0, feedbackGiven: 0, tipsRequested: 0 },
    xpGain: 0,
  };

  await db.runTransaction(async (tx) => {
    const [userSnap, countersSnap, dailySnap] = await Promise.all([
      tx.get(userRef),
      tx.get(countersRef),
      tx.get(dailyRef),
    ]);

    const now = Timestamp.now();
    const user = userSnap.exists ? userSnap.data()! : {};
    const counters = (countersSnap.data() ?? {
      itemsAdded: 0, outfitsSaved: 0, feedbackGiven: 0, tipsRequested: 0,
    }) as Counters;
    const dailyData = (dailySnap.data() ?? { date: todayKeyUTC(), counts: {} }) as {
      date: string; counts: Record<string, number>;
    };

    // Per-day occurrence cap
    const occ = dailyData.counts[event] ?? 0;
    if (occ >= MAX_PER_DAY[event]) {
      // nothing to award, but still return current state
      const xp = user.xp ?? 0;
      const { level, nextLevelXp } = computeLevel(xp);
      result = {
        xp, level, nextLevelXp,
        badges: user.badges ?? {},
        counters,
        xpGain: 0,
      };
      return;
    }

    // Increment event counter for the day
    dailyData.counts[event] = occ + 1;
    tx.set(dailyRef, dailyData, { merge: true });

    // Update feature counters (if mapped)
    const counterKey = COUNTER_KEYS[event];
    if (counterKey) {
      (counters as any)[counterKey] = (counters as any)[counterKey] + 1;
      tx.set(countersRef, counters, { merge: true });
    }

    // Streak update if daily_open
    if (event === "daily_open") {
      const s = updateStreakIfDailyOpen(user.lastActive, now);
      if (s.setTo != null) tx.update(userRef, { streakCount: s.setTo });
      else if (s.streakInc > 0) tx.update(userRef, { streakCount: FieldValue.increment(1) });
      tx.update(userRef, { lastActive: now });
    } else {
      // still keep lastActive updated
      tx.update(userRef, { lastActive: now });
    }

    // XP & Level
    const xpGain = XP_PER_EVENT[event];
    const newXp = (user.xp ?? 0) + xpGain;
    const { level, nextLevelXp } = computeLevel(newXp);
    tx.set(userRef, {
      xp: newXp,
      level,
      nextLevelXp,
      updatedAt: now,
    }, { merge: true });

    // Badges (may depend on updated counters / streak)
    await grantBadges(uid, tx);

    const updatedUser = { ...(await tx.get(userRef)).data()! };
    result = {
      xp: updatedUser.xp ?? newXp,
      level: updatedUser.level ?? level,
      nextLevelXp: updatedUser.nextLevelXp ?? nextLevelXp,
      badges: updatedUser.badges ?? {},
      counters,
      xpGain,
    };
  });

  return result;
}
