// src/utils/awardXp.ts
import { getFunctions, httpsCallable, connectFunctionsEmulator } from "firebase/functions";
import app from "../firebase.ts";

/** Event types your backend accepts (kept in sync with Cloud Functions). */
export type XpEventType =
  | "add_item"
  | "save_outfit"
  | "feedback"
  | "use_tip"
  | "remove_item"
  | "mark_unused";

/** Payload sent to the callable. */
type AwardXpPayload = {
  type: XpEventType;
  meta?: Record<string, unknown>;
};

/** Response shape returned by the callable (mirrors functions index.ts). */
export type AwardXpResponse = {
  capped: boolean;
  remaining: number;
  usedToday: number;
  newXp?: number;
  newLevel?: number;
  newlyEarned?: string[];
};

const REGION = "us-central1";

/** Initialize Functions (and optionally point to emulator in dev). */
const functions = getFunctions(app, REGION);

// Opt-in emulator support (set EXPO_PUBLIC_USE_FIREBASE_EMULATORS=true in .env for local dev)
if (
  typeof __DEV__ !== "undefined" &&
  __DEV__ &&
  process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === "true"
) {
  try {
    // 127.0.0.1 avoids Android emulator loopback issues
    connectFunctionsEmulator(functions, "127.0.0.1", 5001);
    // eslint-disable-next-line no-console
    console.log("[awardXp] Connected Functions to emulator at 127.0.0.1:5001");
  } catch {
    // ignore if already connected
  }
}

/** Strongly-typed callable. */
const awardXpCallable = httpsCallable<AwardXpPayload, AwardXpResponse>(
  functions,
  "awardXp"
);

/**
 * Server-authoritative XP award.
 * @param type One of the accepted event types.
 * @param meta Optional metadata (e.g., { weatherBased: true }).
 */
export async function awardXp(
  type: XpEventType,
  meta?: Record<string, unknown>
): Promise<AwardXpResponse> {
  try {
    const { data } = await awardXpCallable({ type, meta });
    // In practice `data` should always exist; this fallback prevents undefined usage.
    return (
      data ?? {
        capped: false,
        remaining: 0,
        usedToday: 0,
      }
    );
  } catch (err: any) {
    // Normalize Firebase callable errors (e.g., "functions/unauthenticated")
    const rawCode: string | undefined = err?.code;
    const code = rawCode?.startsWith("functions/")
      ? rawCode.slice("functions/".length)
      : rawCode ?? "unknown";

    // Surface a concise, UI-friendly message but keep original error for logging
    const message: string =
      err?.message ??
      (code === "unauthenticated"
        ? "Please sign in to earn XP."
        : code === "invalid-argument"
        ? "That XP action isn’t allowed."
        : "Couldn’t award XP right now. Please try again.");

    // Re-throw preserving important fields so callers can branch on `code`
    const e = new Error(message) as Error & { code?: string; original?: unknown };
    (e as any).code = code;
    (e as any).original = err;
    throw e;
  }
}

/* ---------- Optional convenience wrappers (nice for call sites) ---------- */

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
