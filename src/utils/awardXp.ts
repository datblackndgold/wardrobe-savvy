// src/utils/awardXp.ts
import {
  doc,
  runTransaction,
  serverTimestamp,
  FirestoreError,
} from "firebase/firestore";
import { auth, db } from "../firebase.ts";

/**
 * Event types you use around the app.
 * Keep this union in sync with your real events.
 */
export type XpEventType =
  | "add_item"
  | "save_outfit"
  | "feedback"
  | "use_tip"
  | "remove_item"
  | "mark_unused";

/**
 * Kept for compatibility with the old callable-based version.
 * Some fields are now best-effort (capped/remaining).
 */
export type AwardXpResponse = {
  capped: boolean;
  remaining: number;
  usedToday: number;
  newXp?: number;
  newLevel?: number;
  newlyEarned?: string[];
};

const XP_PER_LEVEL = 200;

/**
 * Simple XP table per event type.
 * Tune these numbers as you like – this is the source of truth for how
 * many points each action gives.
 */
const XP_TABLE: Record<XpEventType, number> = {
  add_item: 10,
  save_outfit: 15,
  feedback: 5,
  use_tip: 5,
  // Previously 0 → now small rewards so users *see* points move:
  remove_item: 3,
  mark_unused: 3,
};

/** Basic UTC day diff for streak logic. */
function diffDaysUTC(aISO: string, bISO: string): number {
  const a = new Date(aISO + "T00:00:00Z");
  const b = new Date(bISO + "T00:00:00Z");
  const ms = b.getTime() - a.getTime();
  return Math.floor(ms / 86400000);
}

/**
 * Award XP client-side via Firestore transaction (no Cloud Function).
 * This avoids `functions/unauthenticated` while still being safe & atomic.
 */
export async function awardXp(
  type: XpEventType,
  _meta?: Record<string, unknown>
): Promise<AwardXpResponse> {
  const user = auth.currentUser;

  if (!user) {
    const err = new Error("Please sign in to earn XP.") as Error & { code?: string };
    err.code = "unauthenticated";
    throw err;
  }

  const uid = user.uid;
  const userRef = doc(db, "users", uid);
  const todayISO = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      const nowServer = serverTimestamp();

      const data = (snap.exists() ? snap.data() : {}) as any;

      const currentXp = Number.isFinite(data?.xp) ? Number(data.xp) : 0;
      const currentLevel = Number.isFinite(data?.level) ? Number(data.level) : 1;
      const lastActionDate =
        typeof data?.lastActionDate === "string" ? data.lastActionDate : null;
      const prevStreak = Number.isFinite(data?.streakCount)
        ? Number(data.streakCount)
        : 0;
      const counters: Record<string, number> = {
        ...(data?.counters || {}),
      };
      const oldBadges: string[] = Array.isArray(data?.badges)
        ? [...data.badges]
        : [];

      // ----- XP + Level -----
      const xpGain = XP_TABLE[type] ?? 0;
      const newXp = Math.max(0, currentXp + xpGain);

      // Levels start at 1; each full 200 XP gives a new level.
      const newLevel =
        newXp <= 0 ? 1 : Math.max(1, Math.floor(newXp / XP_PER_LEVEL) + 1);

      // ----- Streak -----
      let newStreak = prevStreak || 0;
      if (!lastActionDate) {
        // First tracked action ever
        newStreak = 1;
      } else {
        const d = diffDaysUTC(lastActionDate, todayISO);
        if (d === 0) {
          // same day → keep streak
        } else if (d === 1) {
          // yesterday → streak continues
          newStreak = (prevStreak || 0) + 1;
        } else {
          // gap → reset streak
          newStreak = 1;
        }
      }

      // ----- Counters -----
      counters[type] = (counters[type] || 0) + 1;

      // ----- Badges (simple starter logic) -----
      const badgeSet = new Set<string>(oldBadges);
      if ((counters["add_item"] || 0) >= 10) {
        badgeSet.add("10 items logged");
      }
      if (newStreak >= 7) {
        badgeSet.add("7-day streak");
      }
      if (newXp >= 500) {
        badgeSet.add("500 XP Club");
      }
      const newBadges = Array.from(badgeSet);
      const newlyEarned = newBadges.filter((b) => !oldBadges.includes(b));

      const update: any = {
        xp: newXp,
        level: newLevel,
        streakCount: newStreak,
        lastActionDate: todayISO,
        counters,
        badges: newBadges,
        updatedAt: nowServer,
      };

      // On first write, also set joinDate/createdAt.
      if (!snap.exists()) {
        update.joinDate = nowServer;
        update.createdAt = nowServer;
      } else {
        // Backfill joinDate if missing on older accounts so "Member since"
        // has a value after the next XP event.
        if (!data?.joinDate) {
          update.joinDate = data?.createdAt || nowServer;
        }
      }

      tx.set(userRef, update, { merge: true });

      const usedToday = counters[type] || 0;

      const response: AwardXpResponse = {
        // No hard cap implemented yet; these are placeholders kept for API compatibility.
        capped: false,
        remaining: 0,
        usedToday,
        newXp,
        newLevel,
        newlyEarned,
      };

      return response;
    });

    return result;
  } catch (err: any) {
    if ((err as FirestoreError)?.code) {
      console.log(
        "[awardXp] Firestore error:",
        (err as FirestoreError).code,
        err.message
      );
      const e = new Error(
        err.message || (err as FirestoreError).code
      ) as Error & {
        code?: string;
        original?: unknown;
      };
      e.code = (err as FirestoreError).code;
      e.original = err;
      throw e;
    }

    console.log("[awardXp] Unknown error:", err);
    const e = new Error(err?.message || "Could not award XP.") as Error & {
      code?: string;
      original?: unknown;
    };
    e.code = "unknown";
    e.original = err;
    throw e;
  }
}

/* ---------- Optional convenience wrappers (still supported) ---------- */

export const awardXpAddItem = (meta?: Record<string, unknown>) =>
  awardXp("add_item", meta);

export const awardXpSaveOutfit = (meta?: Record<string, unknown>) =>
  awardXp("save_outfit", meta);

export const awardXpFeedback = (meta?: Record<string, unknown>) =>
  awardXp("feedback", meta);

export const awardXpUseTip = (meta?: Record<string, unknown>) =>
  awardXp("use_tip", meta);

export const awardXpRemoveItem = (meta?: Record<string, unknown>) =>
  awardXp("remove_item", meta);

export const awardXpMarkUnused = (meta?: Record<string, unknown>) =>
  awardXp("mark_unused", meta);
