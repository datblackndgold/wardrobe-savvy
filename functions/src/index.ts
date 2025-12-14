/* ------------------------------ v2 HTTPS ------------------------------- */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

/* ------------------------------ Admin SDK ------------------------------ */
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

/* ------------------------------- Your AI ------------------------------- */
import * as ai from "./ai";

/* --------------------------- Bootstrap Admin --------------------------- */
initializeApp();
const db = getFirestore();

/* ------------------------------ Secrets -------------------------------- */
const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY"); // set via `firebase functions:secrets:set OPENAI_API_KEY`
const GOOGLE_VISION_API_KEY = defineSecret("GOOGLE_VISION_API_KEY"); // set via `firebase functions:secrets:set GOOGLE_VISION_API_KEY`

const REGION = "us-central1";

/* =========================================================================
 *                             AI CALLABLES (v2)
 * ========================================================================= */
export const analyzeOnboarding = onCall(
  { region: REGION, cors: true, secrets: [OPENAI_API_KEY] },
  async (req) => {
    try {
      return await ai.analyzeOnboarding(req.data);
    } catch (err: any) {
      logger.error("analyzeOnboarding failed", { err: String(err) });
      throw new HttpsError(
        "failed-precondition",
        err?.message ?? "persona generation failed"
      );
    }
  }
);

export const embedAnswers = onCall(
  { region: REGION, cors: true, secrets: [OPENAI_API_KEY] },
  async (req) => {
    try {
      return await ai.embedAnswers(req.data);
    } catch (err: any) {
      logger.error("embedAnswers failed", { err: String(err) });
      throw new HttpsError(
        "failed-precondition",
        err?.message ?? "embedding failed"
      );
    }
  }
);

export const generateTips = onCall(
  { region: REGION, cors: true, secrets: [OPENAI_API_KEY] },
  async (req) => {
    try {
      return await ai.generateTips(req.data);
    } catch (err: any) {
      logger.error("generateTips failed", { err: String(err) });
      throw new HttpsError(
        "failed-precondition",
        err?.message ?? "tips failed"
      );
    }
  }
);

/* =========================================================================
 *                 IMAGE ANALYSIS (SECURE) — v2 callables
 * =========================================================================
 * Your app calls:
 * - httpsCallable(functions, "visionAnnotate")  -> returns Google Vision JSON
 * - httpsCallable(functions, "openaiVisionGuess") -> returns { guess }
 *
 * IMPORTANT:
 * - Keys live ONLY here (server-side secrets).
 * - Client NEVER uses Vision/OpenAI keys.
 */

export const visionAnnotate = onCall(
  { region: REGION, cors: true, secrets: [GOOGLE_VISION_API_KEY] },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

    const base64 = req.data?.base64 as string | undefined;
    if (!base64 || typeof base64 !== "string") {
      throw new HttpsError("invalid-argument", "Missing base64.");
    }

    // Guard: base64 can be huge
    if (base64.length > 7_000_000) {
      throw new HttpsError("invalid-argument", "Image too large.");
    }

    const body = {
      requests: [
        {
          image: { content: base64 },
          features: [
            { type: "LABEL_DETECTION", maxResults: 10 },
            { type: "IMAGE_PROPERTIES", maxResults: 1 },
          ],
        },
      ],
    };

    const apiKey = GOOGLE_VISION_API_KEY.value();

    try {
      const resp = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );

      if (!resp.ok) {
        const text = await resp.text().catch(() => "");
        logger.error("visionAnnotate failed", { status: resp.status, text });
        throw new HttpsError(
          "internal",
          text || `Vision error: ${resp.status}`
        );
      }

      return await resp.json();
    } catch (err: any) {
      logger.error("visionAnnotate exception", { err: String(err) });
      throw new HttpsError("internal", err?.message ?? "Vision call failed");
    }
  }
);

export const openaiVisionGuess = onCall(
  { region: REGION, cors: true, secrets: [OPENAI_API_KEY] },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

    const base64 = req.data?.base64 as string | undefined;
    if (!base64 || typeof base64 !== "string") {
      throw new HttpsError("invalid-argument", "Missing base64.");
    }

    if (base64.length > 7_000_000) {
      throw new HttpsError("invalid-argument", "Image too large.");
    }

    const apiKey = OPENAI_API_KEY.value();

    // Strict category list (matches your clothingKeywords universe)
    const prompt =
      'Return ONLY one lowercase category from: shirt,tshirt,blouse,top,hoodie,jacket,coat,sweater,cardigan,dress,pants,jeans,shorts,skirt,leggings,sweatpants. If unsure: "unknown".';

    try {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                {
                  type: "image_url",
                  image_url: { url: `data:image/jpeg;base64,${base64}` },
                },
              ],
            },
          ],
          max_tokens: 30,
        }),
      });

      if (!resp.ok) {
        const text = await resp.text().catch(() => "");
        logger.error("openaiVisionGuess failed", { status: resp.status, text });
        throw new HttpsError(
          "internal",
          text || `OpenAI error: ${resp.status}`
        );
      }

      const data: any = await resp.json();
      const raw = data?.choices?.[0]?.message?.content ?? "";
      const guess = String(raw).trim().toLowerCase();

      return { guess: guess || "unknown" };
    } catch (err: any) {
      logger.error("openaiVisionGuess exception", { err: String(err) });
      throw new HttpsError("internal", err?.message ?? "OpenAI call failed");
    }
  }
);

/* =========================================================================
 *                      GAMIFICATION: XP & BADGES (v2)
 * ========================================================================= */
type AwardXpPayload = { type: string; meta?: Record<string, any> };
type AwardXpResponse = {
  capped: boolean;
  remaining: number;
  usedToday: number;
  newXp?: number;
  newLevel?: number;
  newlyEarned?: string[];
};

const DAILY_CAP = 500;

const XP_VALUES: Record<string, number> = {
  add_item: 20,
  save_outfit: 30,
  feedback: 10,
  use_tip: 15,
  remove_item: 15,
  mark_unused: 15,
};

function todayET(): string {
  const nowET = new Date(
    new Date().toLocaleString("en-US", { timeZone: "America/New_York" })
  );
  const y = nowET.getFullYear();
  const m = String(nowET.getMonth() + 1).padStart(2, "0");
  const d = String(nowET.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isYesterdayET(prevYmd?: string | null): boolean {
  if (!prevYmd) return false;
  const nowET = new Date(
    new Date().toLocaleString("en-US", { timeZone: "America/New_York" })
  );
  const prev = new Date(`${prevYmd}T00:00:00`);
  const msPerDay = 24 * 60 * 60 * 1000;
  const diffDays = Math.floor((nowET.getTime() - prev.getTime()) / msPerDay);
  return diffDays === 1;
}

function computeLevel(totalXp: number): number {
  return Math.floor(totalXp / 200) + 1;
}

/** Server-authoritative XP award with badge logic + daily cap; stores profile at users/{uid}. */
export const awardXp = onCall(
  { region: REGION, cors: true },
  async (req): Promise<AwardXpResponse> => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

    const { type, meta } = (req.data ?? {}) as AwardXpPayload;
    if (!type || !(type in XP_VALUES)) {
      throw new HttpsError("invalid-argument", `Unknown XP event type: ${type}`);
    }

    const today = todayET();
    const userRef = db.doc(`users/${uid}`);
    const dailyRef = db.doc(`users/${uid}/stats/d_${today}`);
    const eventsCol = db.collection(`users/${uid}/xpEvents`);
    const newlyEarned: string[] = [];

    const res = await db.runTransaction(async (tx) => {
      // --- Read first (Firestore txn rule) ---
      const userSnap = await tx.get(userRef);

      const baseUser = {
        displayName: "",
        photoURL: "",
        level: 1,
        xp: 0,
        badges: [] as string[],
        joinDate: FieldValue.serverTimestamp(),
        counters: {
          add_item: 0,
          save_outfit: 0,
          feedback: 0,
          use_tip: 0,
          remove_item: 0,
          mark_unused: 0,
        } as Record<string, number>,
        streakCount: 0,
        lastActionDate: null as string | null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      const user = (userSnap.exists ? (userSnap.data() as any) : baseUser);

      // If missing, seed defaults (write AFTER reads)
      if (!userSnap.exists) {
        tx.set(userRef, baseUser);
      }

      // Streak logic (ET)
      const prevStreak =
        typeof user.streakCount === "number" ? user.streakCount : 0;
      const lastActionDate = (user.lastActionDate as string | null) ?? null;
      let streak = prevStreak;
      if (lastActionDate === today) {
        // same day
      } else if (isYesterdayET(lastActionDate)) {
        streak += 1;
      } else {
        streak = 1;
      }

      // Daily cap
      const dailySnap = await tx.get(dailyRef);
      const usedToday = dailySnap.exists
        ? Number(dailySnap.get("total") || 0)
        : 0;
      const requested = XP_VALUES[type];
      const remainingBefore = Math.max(DAILY_CAP - usedToday, 0);
      const toApply = Math.min(requested, remainingBefore);

      // Counters + badges
      const counters: Record<string, number> = {
        add_item: 0,
        save_outfit: 0,
        feedback: 0,
        use_tip: 0,
        remove_item: 0,
        mark_unused: 0,
        ...(user.counters ?? {}),
      };
      counters[type] = (counters[type] ?? 0) + 1;

      const badges: string[] = Array.isArray(user.badges) ? [...user.badges] : [];
      const has = (b: string) => badges.includes(b);
      const earn = (b: string) => {
        if (!has(b)) {
          badges.push(b);
          newlyEarned.push(b);
        }
      };

      if (counters["add_item"] >= 5) earn("Starter");
      const removedTotal =
        (counters["remove_item"] ?? 0) + (counters["mark_unused"] ?? 0);
      if (removedTotal >= 5) earn("Closet Curator");
      if (counters["use_tip"] >= 5) earn("Weather-Wise");
      if (streak >= 7) earn("Streak 7");

      // XP & level
      const prevXp = Number(user.xp ?? 0);
      const newXp = prevXp + toApply;
      const newLevel = computeLevel(newXp);

      // Writes
      tx.set(
        userRef,
        {
          xp: newXp,
          level: newLevel,
          badges,
          counters,
          streakCount: streak,
          lastActionDate: today,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      tx.set(
        dailyRef,
        { total: usedToday + toApply, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );

      tx.create(eventsCol.doc(), {
        type,
        value: toApply,
        requested,
        meta: meta ?? {},
        createdAt: FieldValue.serverTimestamp(),
        day: today,
      });

      return {
        toApply,
        usedAfter: usedToday + toApply,
        remainingAfter: Math.max(DAILY_CAP - (usedToday + toApply), 0),
        newXp,
        newLevel,
      };
    });

    return {
      capped: res.toApply === 0,
      remaining: res.remainingAfter,
      usedToday: res.usedAfter,
      newXp: res.newXp,
      newLevel: res.newLevel,
      newlyEarned,
    };
  }
);

/* =========================================================================
 *                       ENSURE PROFILE (v2 callable)
 * ========================================================================= */
/** Creates/initializes users/{uid} root document on demand. */
export const ensureProfile = onCall(
  { region: REGION, cors: true },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

    const userRef = db.doc(`users/${uid}`);
    const snap = await userRef.get();
    if (snap.exists) return { created: false };

    await userRef.set({
      displayName: "",
      photoURL: "",
      level: 1,
      xp: 0,
      badges: [] as string[],
      joinDate: FieldValue.serverTimestamp(),
      counters: {
        add_item: 0,
        save_outfit: 0,
        feedback: 0,
        use_tip: 0,
        remove_item: 0,
        mark_unused: 0,
      } as Record<string, number>,
      streakCount: 0,
      lastActionDate: null as string | null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdFromCallable: true,
    });

    return { created: true };
  }
);
