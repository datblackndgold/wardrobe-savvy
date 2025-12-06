// src/utils/saveOutfit.ts
import { db, auth } from "../firebase.ts";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc,
  limit as fsLimit,
  Timestamp,
} from "firebase/firestore";
import { FREE_LIMITS } from "./proLimits.ts";
import { awardXpSaveOutfit } from "./awardXp.ts";

/**
 * Minimal, Firestore-serializable shape for a wardrobe item.
 * (Rules only check array size; app enforces shape.)
 */
export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  confidence?: number; // 0..1 or 0..100 (we normalize later)
};

export type Season = "all" | "spring" | "summer" | "fall" | "winter";

export type SaveOutfitOptions = {
  name?: string; // defaults to "Saved outfit"
  tags?: string[]; // trimmed, deduped, max 25
  season?: Season | string; // normalized to allowed, lowercase
  confidenceOverride?: number; // overrides averaged item confidence
};

/* ──────────────────────────────────────────────────────────────────────────
   Helpers
   ────────────────────────────────────────────────────────────────────────── */

/** Fast deterministic hash (not cryptographic) for duplicate prevention. */
function simpleHash(str: string): string {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = (h1 ^ (h1 >>> 16)) >>> 0;
  h2 = (h2 ^ (h2 >>> 16)) >>> 0;
  return (h1.toString(16) + h2.toString(16)).padStart(16, "0"); // <= 32 chars
}

/** Normalize + cap inputs for building a stable duplicate-prevention hash. */
function buildOutfitHash(
  items: WardrobeItem[],
  tags: string[] = [],
  season: Season = "all"
): string {
  const payload = {
    itemIds: [...new Set(items.map((i) => String(i.id)))].sort(),
    tags: [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].sort(),
    season: (season ?? "all").toLowerCase(),
  };
  return simpleHash(JSON.stringify(payload));
}

/** Normalize confidence to 0..100 if caller passed 0..1. */
function normalizeConfidence(conf: number): number {
  if (!Number.isFinite(conf)) return 0;
  if (conf <= 1) return Math.round(Math.max(0, Math.min(1, conf)) * 100);
  return Math.round(Math.max(0, Math.min(100, conf)));
}

/** Average item confidence (safe if some items lack it). */
function averageItemConfidence(items: WardrobeItem[]): number {
  if (!items.length) return 0;
  const present = items
    .map((it) => (typeof it.confidence === "number" ? it.confidence : undefined))
    .filter((v): v is number => typeof v === "number");
  if (!present.length) return 0;
  return present.reduce((a, b) => a + b, 0) / present.length;
}

/** Dynamic RevenueCat check; falls back to "not pro" on any failure. */
async function isUserPro(): Promise<boolean> {
  try {
    // Dynamic import so web / Expo Go doesn't crash if native module is missing
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const lib = await import("react-native-purchases");
    const Purchases = (lib as any)?.default ?? (lib as any);
    const customerInfo = await Purchases.getCustomerInfo();
    const active = customerInfo?.entitlements?.active || {};
    return Boolean(active["pro"]);
  } catch {
    return false;
  }
}

/** Validate input items. Throws with user-friendly messages. */
function validateOutfit(outfit: WardrobeItem[]) {
  if (!Array.isArray(outfit) || outfit.length === 0) {
    throw new Error("No outfit items provided.");
  }
  for (const [idx, item] of outfit.entries()) {
    if (!item?.id || !item?.imageUrl || !item?.category || !item?.color) {
      throw new Error(
        `Outfit item #${idx + 1} is missing a required field (id, imageUrl, category, color).`
      );
    }
  }
}

/** Normalize + validate season against allowed set (lowercase only). */
function normalizeSeason(input?: string): Season {
  const s = String(input || "all").toLowerCase();
  const allowed: Season[] = ["all", "spring", "summer", "fall", "winter"];
  return (allowed.includes(s as Season) ? s : "all") as Season;
}

/* ──────────────────────────────────────────────────────────────────────────
   Public API
   ────────────────────────────────────────────────────────────────────────── */

/**
 * Save an outfit to users/{uid}/savedOutfits with fields that exactly match
 * your Firestore rules:
 * {
 *   name, tags, season, items, confidence, createdAt, createdAtISO, hash, schemaVersion
 * }
 * - Caps tags at 25 and items at 10.
 * - Normalizes confidence to 0..100, season to allowed lowercase.
 * - Duplicate prevention by (items + tags + season) hash.
 * - Deterministic id "outfit_<hash>" (falls back to addDoc if a race occurs).
 * - Enforces free-tier cap for non-Pro users (RevenueCat), **best-effort only**.
 * - Returns the saved (or existing) document id.
 * - Awards XP on success (best-effort).
 */
export async function saveOutfitToFavorites(
  outfit: WardrobeItem[],
  opts: SaveOutfitOptions = {}
): Promise<string> {
  // 1) Validate outfit items
  validateOutfit(outfit);

  // 2) Require auth
  const user = auth.currentUser;
  if (!user?.uid) throw new Error("You must be signed in to save outfits.");
  const uid = user.uid;

  // 3) RevenueCat Pro check + free-tier cap (best effort: NEVER blocks on error)
  const pro = await isUserPro();
  if (!pro) {
    try {
      const existing = await getDocs(collection(db, "users", uid, "savedOutfits"));
      const freeCap =
        typeof FREE_LIMITS?.savedOutfits === "number" ? FREE_LIMITS.savedOutfits : 1;

      if (existing.size >= freeCap) {
        throw new Error(
          `Free users can save up to ${freeCap} outfits. Upgrade to Pro for unlimited saves.`
        );
      }
    } catch (err) {
      // If the limit-check query itself fails (rules/network/etc), we do NOT
      // block the save. We just log and continue so the user never sees a
      // mysterious "Unable to check save limits" error.
      console.warn("[saveOutfit] Failed to check save limits; allowing save anyway:", err);
    }
  }

  // 4) Normalize inputs to match Firestore rules exactly
  const safeItems = outfit
    .slice(0, 10) // <= 10 items
    .map((i) => ({
      id: String(i.id),
      imageUrl: String(i.imageUrl),
      category: String(i.category),
      color: String(i.color),
      ...(typeof i.confidence === "number" ? { confidence: i.confidence } : {}),
    }));

  const name = opts.name?.trim() || "Saved outfit"; // non-empty
  const tags = [...new Set((opts.tags || []).map((t) => t.trim()).filter(Boolean))].slice(
    0,
    25
  ); // <= 25
  const season = normalizeSeason(opts.season as string);

  // Confidence: override or average of items, normalized to 0..100
  const rawConfidence =
    typeof opts.confidenceOverride === "number"
      ? opts.confidenceOverride
      : averageItemConfidence(safeItems);
  const confidence = normalizeConfidence(rawConfidence);

  // 5) Duplicate-prevention hash (items + tags + season)
  const hash = buildOutfitHash(safeItems, tags, season);

  // 6) Fast duplicate check by hash
  try {
    const qDup = query(
      collection(db, "users", uid, "savedOutfits"),
      where("hash", "==", hash),
      fsLimit(1)
    );
    const dupSnap = await getDocs(qDup);
    if (!dupSnap.empty) {
      // Already saved; optionally award XP anyway (idempotent/capped server-side).
      try {
        await awardXpSaveOutfit({ dedupHit: true });
      } catch {}
      return dupSnap.docs[0].id;
    }
  } catch (err) {
    console.warn("[saveOutfit] duplicate query failed; continuing deterministically", err);
  }

  // 7) Deterministic document id derived from the hash
  const docId = `outfit_${hash}`;
  const ref = doc(db, "users", uid, "savedOutfits", docId);

  // 8) Build final payload — EXACTLY the fields your rules allow
  const payload = {
    name, // string (non-empty)
    tags, // string[] (<=25)
    season, // 'all'|'spring'|'summer'|'fall'|'winter'
    items: safeItems, // any[] (1..10); app enforces element shape
    confidence, // number 0..100
    createdAt: Timestamp.now(), // timestamp (not serverTimestamp)
    createdAtISO: new Date().toISOString(), // optional string <= 128
    hash, // string 1..128
    schemaVersion: 2, // number >= 1
  };

  // 9) Write (idempotent across identical outfits)
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      try {
        await awardXpSaveOutfit({ deterministicHit: true });
      } catch {}
      return docId;
    }

    await setDoc(ref, payload, { merge: false });

    // 🎉 Best-effort XP award (server caps per day)
    try {
      await awardXpSaveOutfit({ deterministicWrite: true });
    } catch {}

    return docId;
  } catch (err: any) {
    console.error("[saveOutfit] setDoc failed; attempting addDoc fallback", {
      uid,
      docId,
      error: String(err?.message || err),
    });

    // 10) Rare race: fallback to random addDoc to avoid blocking user
    try {
      const added = await addDoc(collection(db, "users", uid, "savedOutfits"), payload);

      try {
        await awardXpSaveOutfit({ addDocFallback: true });
      } catch {}

      return added.id;
    } catch (fallbackErr) {
      console.error("[saveOutfit] addDoc fallback failed:", fallbackErr);
      throw new Error(
        "We couldn’t save this outfit right now. Please check your connection and try again."
      );
    }
  }
}

/** Optional alias for convenience if other files call saveOutfit() */
export const saveOutfit = saveOutfitToFavorites;

// For unit tests / debugging
export const __internal = {
  buildOutfitHash,
  simpleHash,
  normalizeConfidence,
  normalizeSeason,
};
