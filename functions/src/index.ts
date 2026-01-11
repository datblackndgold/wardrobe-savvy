/* eslint-disable linebreak-style */

/* ------------------------------ v2 HTTPS ------------------------------- */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

/* ------------------------------ Admin SDK ------------------------------ */
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

/* ------------------------------ Node utils ----------------------------- */
import { randomUUID } from "crypto";

/* --------------------------- Bootstrap Admin --------------------------- */
initializeApp();
const db = getFirestore();
const bucket = getStorage().bucket();

/* ------------------------------ Secrets -------------------------------- */
const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const GOOGLE_VISION_API_KEY = defineSecret("GOOGLE_VISION_API_KEY");

/** ✅ NEW: for background removal cutouts (remove.bg) */
const REMOVEBG_API_KEY = defineSecret("REMOVEBG_API_KEY");

const REGION = "us-central1";

/* =========================================================================
 * IMPORTANT FIX:
 * - Do NOT import ./ai at top-level.
 * - Lazy import inside each callable to avoid deploy analyzer timeout.
 * ========================================================================= */
async function loadAI() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return await import("./ai");
}

/* =========================================================================
 *                               HELPERS
 * ========================================================================= */

function stripDataUrlPrefix(b64: string): string {
  if (!b64) return "";
  const idx = b64.indexOf("base64,");
  if (idx !== -1) return b64.slice(idx + "base64,".length).trim();
  return b64.trim();
}

/**
 * Estimate decoded bytes of base64 without decoding.
 */
function estimateBase64Bytes(b64: string): number {
  const len = b64.length;
  if (!len) return 0;

  let padding = 0;
  if (b64.endsWith("==")) padding = 2;
  else if (b64.endsWith("=")) padding = 1;

  return Math.floor((len * 3) / 4) - padding;
}

/**
 * Abortable fetch (timeout)
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function parseRemoveBgError(resp: Response): Promise<string> {
  try {
    const text = await resp.text().catch(() => "");
    // remove.bg often returns JSON like: { errors: [{ title, detail }] }
    try {
      const j = JSON.parse(text);
      const first = j?.errors?.[0];
      const msg = first?.title || first?.detail || text;
      return String(msg).slice(0, 400);
    } catch {
      return String(text).slice(0, 400);
    }
  } catch {
    return `remove.bg failed with status ${resp.status}`;
  }
}

/* =========================================================================
 *                             AI CALLABLES (v2)
 * ========================================================================= */
export const analyzeOnboarding = onCall(
  { region: REGION, cors: true, secrets: [OPENAI_API_KEY] },
  async (req) => {
    try {
      const ai = await loadAI();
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
      const ai = await loadAI();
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
      const ai = await loadAI();
      return await ai.generateTips(req.data);
    } catch (err: any) {
      logger.error("generateTips failed", { err: String(err) });
      throw new HttpsError("failed-precondition", err?.message ?? "tips failed");
    }
  }
);

/* =========================================================================
 *                 IMAGE ANALYSIS (SECURE) — v2 callables
 * ========================================================================= */
export const visionAnnotate = onCall(
  { region: REGION, cors: true, secrets: [GOOGLE_VISION_API_KEY] },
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
      const resp = await fetchWithTimeout(
        `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        20_000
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

    const prompt =
      'Return ONLY one lowercase category from: shirt,tshirt,blouse,top,hoodie,jacket,coat,sweater,cardigan,dress,pants,jeans,shorts,skirt,leggings,sweatpants. If unsure: "unknown".';

    try {
      const resp = await fetchWithTimeout(
        "https://api.openai.com/v1/chat/completions",
        {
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
        },
        25_000
      );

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
 *           BACKGROUND REMOVAL — v2 callable (remove.bg) - BASE64 INPUT
 * =========================================================================
 * Client calls: httpsCallable(functions, "removeBg")
 * Payload: { base64: string, size?: "auto"|"preview"|"full"|"4k" }
 * Returns: { pngBase64: string }  // raw base64 (no data URL prefix)
 */
export const removeBg = onCall(
  {
    region: REGION,
    cors: true,
    secrets: [REMOVEBG_API_KEY],
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

    const base64Raw = String(req.data?.base64 || "");
    const size = (req.data?.size || "auto") as "auto" | "preview" | "full" | "4k";

    if (!base64Raw) throw new HttpsError("invalid-argument", "Missing base64.");

    const base64 = stripDataUrlPrefix(base64Raw);
    if (!base64) throw new HttpsError("invalid-argument", "Invalid base64.");

    // Input limit (decoded) - keep conservative for callable payloads + speed + cost control
    const decodedBytes = estimateBase64Bytes(base64);
    const MAX_INPUT_BYTES = 6 * 1024 * 1024; // 6MB decoded

    if (!decodedBytes || decodedBytes < 1) {
      throw new HttpsError("invalid-argument", "Invalid base64 input.");
    }
    if (decodedBytes > MAX_INPUT_BYTES) {
      throw new HttpsError(
        "resource-exhausted",
        `Image too large (${Math.round(decodedBytes / 1024 / 1024)}MB). Please resize/compress first.`
      );
    }

    const apiKey = REMOVEBG_API_KEY.value();
    if (!apiKey) {
      throw new HttpsError("failed-precondition", "REMOVEBG_API_KEY not available.");
    }

    try {
      const resp = await fetchWithTimeout(
        "https://api.remove.bg/v1.0/removebg",
        {
          method: "POST",
          headers: {
            "X-Api-Key": apiKey,
            "Content-Type": "application/json",
            Accept: "image/png",
          },
          body: JSON.stringify({
            image_file_b64: base64,
            size,
            format: "png",
          }),
        },
        45_000
      );

      if (!resp.ok) {
        const msg = await parseRemoveBgError(resp);

        if (resp.status === 402) {
          throw new HttpsError("failed-precondition", `remove.bg payment/plan issue: ${msg}`);
        }
        if (resp.status === 429) {
          throw new HttpsError("resource-exhausted", `remove.bg rate limited: ${msg}`);
        }
        if (resp.status >= 400 && resp.status < 500) {
          throw new HttpsError("invalid-argument", `remove.bg rejected input: ${msg}`);
        }
        throw new HttpsError("internal", `remove.bg failed: ${msg}`);
      }

      const arrayBuf = await resp.arrayBuffer();
      const pngBuffer = Buffer.from(arrayBuf);

      // Output limit too
      const MAX_OUTPUT_BYTES = 7 * 1024 * 1024; // 7MB
      if (pngBuffer.byteLength > MAX_OUTPUT_BYTES) {
        throw new HttpsError(
          "resource-exhausted",
          `Output PNG too large (${Math.round(pngBuffer.byteLength / 1024 / 1024)}MB). Resize input first.`
        );
      }

      const pngBase64 = pngBuffer.toString("base64");
      return { pngBase64 };
    } catch (err: any) {
      logger.error("removeBg exception", { err: String(err) });
      if (err?.code && typeof err.code === "string") throw err;
      throw new HttpsError("internal", err?.message ?? "Background removal failed");
    }
  }
);

/* =========================================================================
 *           BACKGROUND REMOVAL — v2 callable (remove.bg) - ITEM ID FLOW
 * =========================================================================
 * Client calls: httpsCallable(functions, "removeWardrobeItemBackground")
 * Payload: { itemId: string, force?: boolean }
 *
 * Reads:  users/{uid}/wardrobeItems/{itemId}
 * Writes: tryOnPngUrl, tryOnPngPath, tryOnPngUpdatedAt, tryOnPngProvider
 *
 * This avoids sending base64 from the client by using the item's imageUrl.
 */
export const removeWardrobeItemBackground = onCall(
  {
    region: REGION,
    cors: true,
    secrets: [REMOVEBG_API_KEY],
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

    const itemId = String(req.data?.itemId || "").trim();
    const force = Boolean(req.data?.force);

    if (!itemId) throw new HttpsError("invalid-argument", "Missing itemId.");

    const itemRef = db.doc(`users/${uid}/wardrobeItems/${itemId}`);
    const snap = await itemRef.get();

    if (!snap.exists) {
      throw new HttpsError("not-found", "Wardrobe item not found.");
    }

    const data = snap.data() as any;

    // same fallback strategy you use in app
    const imageUrl: string =
      data?.imageUrl || data?.downloadUrl || data?.photoUrl || "";

    if (!imageUrl) {
      throw new HttpsError("failed-precondition", "Item has no imageUrl.");
    }

    // If already has a cutout and not forcing, return it
    if (!force && typeof data?.tryOnPngUrl === "string" && data.tryOnPngUrl) {
      return { alreadyHadCutout: true, tryOnPngUrl: data.tryOnPngUrl as string };
    }

    const apiKey = REMOVEBG_API_KEY.value();
    if (!apiKey) {
      throw new HttpsError("failed-precondition", "REMOVEBG_API_KEY not available.");
    }

    try {
      // remove.bg supports public image URLs (Firebase download URLs work)
      const form = new URLSearchParams();
      form.set("image_url", imageUrl);
      form.set("size", "auto");
      form.set("format", "png");

      const resp = await fetchWithTimeout(
        "https://api.remove.bg/v1.0/removebg",
        {
          method: "POST",
          headers: {
            "X-Api-Key": apiKey,
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "image/png",
          },
          body: form.toString(),
        },
        45_000
      );

      if (!resp.ok) {
        const msg = await parseRemoveBgError(resp);

        logger.error("removeWardrobeItemBackground remove.bg failed", {
          status: resp.status,
          msg,
        });

        if (resp.status === 402) {
          throw new HttpsError("failed-precondition", `remove.bg payment/plan issue: ${msg}`);
        }
        if (resp.status === 429) {
          throw new HttpsError("resource-exhausted", `remove.bg rate limited: ${msg}`);
        }
        if (resp.status >= 400 && resp.status < 500) {
          throw new HttpsError("invalid-argument", `remove.bg rejected input: ${msg}`);
        }

        throw new HttpsError("internal", `remove.bg error: ${msg}`);
      }

      const arrayBuf = await resp.arrayBuffer();
      const pngBuffer = Buffer.from(arrayBuf);

      // Storage path (stable)
      const path = `users/${uid}/wardrobeItems/${itemId}/tryOn.png`;
      const token = randomUUID();

      await bucket.file(path).save(pngBuffer, {
        contentType: "image/png",
        resumable: false,
        metadata: {
          metadata: {
            firebaseStorageDownloadTokens: token,
          },
        },
      });

      const tryOnPngUrl = `https://firebasestorage.googleapis.com/v0/b/${
        bucket.name
      }/o/${encodeURIComponent(path)}?alt=media&token=${token}`;

      await itemRef.set(
        {
          tryOnPngUrl,
          tryOnPngPath: path,
          tryOnPngUpdatedAt: FieldValue.serverTimestamp(),
          tryOnPngProvider: "removebg",
        },
        { merge: true }
      );

      return {
        alreadyHadCutout: false,
        tryOnPngUrl,
        path,
      };
    } catch (err: any) {
      logger.error("removeWardrobeItemBackground exception", { err: String(err) });
      if (err?.code && typeof err.code === "string") throw err;

      throw new HttpsError(
        "internal",
        err?.message ?? "Background removal failed"
      );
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

      const user = userSnap.exists ? (userSnap.data() as any) : baseUser;

      if (!userSnap.exists) {
        tx.set(userRef, baseUser);
      }

      const prevStreak =
        typeof user.streakCount === "number" ? user.streakCount : 0;
      const lastActionDate = (user.lastActionDate as string | null) ?? null;

      let streak = prevStreak;
      if (lastActionDate === today) {
        // same day (no change)
      } else if (isYesterdayET(lastActionDate)) {
        streak += 1;
      } else {
        streak = 1;
      }

      const dailySnap = await tx.get(dailyRef);
      const usedToday = dailySnap.exists
        ? Number(dailySnap.get("total") || 0)
        : 0;

      const requested = XP_VALUES[type];
      const remainingBefore = Math.max(DAILY_CAP - usedToday, 0);
      const toApply = Math.min(requested, remainingBefore);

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

      const prevXp = Number(user.xp ?? 0);
      const newXp = prevXp + toApply;
      const newLevel = computeLevel(newXp);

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
