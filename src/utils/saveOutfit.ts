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
import Purchases from "react-native-purchases";
import { FREE_LIMITS } from "./proLimits.ts";

/**
 * Minimal, Firestore-serializable shape for a wardrobe item.
 */
export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  confidence?: number; // number(0..1 or 0..100) — optional
};

export type Season = "all" | "spring" | "summer" | "fall" | "winter";

export type SaveOutfitOptions = {
  name?: string;                 // Display name (defaults to "Saved outfit")
  tags?: string[];               // e.g. ["streetwear","date-night"]
  season?: Season;               // default "all"
  confidenceOverride?: number;   // if provided, bypass avg(items[].confidence)
};

/* ──────────────────────────────────────────────────────────────────────────
   Internal helpers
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
  return (h1.toString(16) + h2.toString(16)).padStart(16, "0");
}

/** Build the 2.0 duplicate-prevention hash from items + tags + season. */
function buildOutfitHash(
  items: WardrobeItem[],
  tags: string[] = [],
  season: Season = "all"
): string {
  const payload = {
    itemIds: [...new Set(items.map((i) => String(i.id)))].sort(),
    tags: tags
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .sort(),
    season: (season ?? "all").toLowerCase(),
  };
  return simpleHash(JSON.stringify(payload));
}

/** Normalize confidence to 0..100 if caller passed 0..1. */
function normalizeConfidence(conf: number): number {
  if (conf <= 1) return Math.round(conf * 100);
  return Math.round(conf);
}

/** Compute average confidence from items (safe if some items lack it). */
function averageItemConfidence(items: WardrobeItem[]): number {
  if (!items.length) return 0;
  const sum = items.reduce((acc, it) => acc + (typeof it.confidence === "number" ? it.confidence : 0), 0);
  return sum / items.length;
}

/** Checks RevenueCat for Pro status. Falls back to "not pro" on any failure. */
async function isUserPro(): Promise<boolean> {
  try {
    // @ts-ignore — Purchases typing can vary by SDK version
    const customerInfo = await Purchases.getCustomerInfo();
    const active = customerInfo?.entitlements?.active || {};
    return Boolean(active["pro"]);
  } catch (err) {
    console.warn("[saveOutfit] Purchases.getCustomerInfo() failed", err);
    return false;
  }
}

/** Validate outfit payload (throws with clear, user-friendly errors). */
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

/* ──────────────────────────────────────────────────────────────────────────
   Public API
   ────────────────────────────────────────────────────────────────────────── */

/**
 * Save an outfit into users/{uid}/savedOutfits with Saved Outfits 2.0 fields.
 * - Duplicate prevention by (items + tags + season) hash
 * - Deterministic Firestore document ID: "outfit_<hash>"
 * - Free tier limits via RevenueCat
 * - Returns the saved (or existing) document ID
 */
export async function saveOutfitToFavorites(
  outfit: WardrobeItem[],
  opts: SaveOutfitOptions = {}
): Promise<string> {
  // 1) Validate
  validateOutfit(outfit);

  // 2) Require auth
  const user = auth.currentUser;
  if (!user || !user.uid) {
    throw new Error("You must be signed in to save outfits.");
  }
  const uid = user.uid;

  // 3) RevenueCat Pro check + free-tier cap
  const pro = await isUserPro();
  if (!pro) {
    try {
      const snap = await getDocs(collection(db, "users", uid, "savedOutfits"));
      const freeCap =
        typeof FREE_LIMITS?.savedOutfits === "number" ? FREE_LIMITS.savedOutfits : 1;
      if (snap.size >= freeCap) {
        throw new Error(
          `Free users can save up to ${freeCap} outfits. Upgrade to Pro for unlimited saves.`
        );
      }
    } catch (err) {
      console.error("[saveOutfit] Failed to count existing savedOutfits:", err);
      throw new Error("Unable to check save limits. Please try again.");
    }
  }

  // 4) Normalize items to a Firestore-safe array (strip unknown props)
  const items = outfit.map((i) => ({
    id: String(i.id),
    imageUrl: String(i.imageUrl),
    category: String(i.category),
    color: String(i.color),
    ...(typeof i.confidence === "number" ? { confidence: i.confidence } : {}),
  }));

  // 5) Prepare 2.0 fields
  const name = (opts.name?.trim() || "Saved outfit");
  const tags = (opts.tags || []).map((t) => t.trim()).filter(Boolean);
  const season: Season = opts.season ?? "all";

  // Confidence: use override if provided, otherwise average from items.
  const rawConfidence =
    typeof opts.confidenceOverride === "number"
      ? opts.confidenceOverride
      : averageItemConfidence(items);
  const confidence = normalizeConfidence(rawConfidence);

  // 6) Duplicate-prevention hash (items + tags + season)
  const hash = buildOutfitHash(items, tags, season);

  // 7) If a doc already exists with the same hash, return its id (works with any doc id)
  try {
    const qDup = query(
      collection(db, "users", uid, "savedOutfits"),
      where("hash", "==", hash),
      fsLimit(1)
    );
    const dupSnap = await getDocs(qDup);
    if (!dupSnap.empty) {
      // Found an existing outfit with identical (items,tags,season)
      return dupSnap.docs[0].id;
    }
  } catch (err) {
    // Non-fatal: inability to query shouldn't block saves; we'll still write deterministically below
    console.warn("[saveOutfit] duplicate query failed; continuing with deterministic ID", err);
  }

  // 8) Deterministic document id derived from the hash
  const docId = `outfit_${hash}`;
  const ref = doc(db, "users", uid, "savedOutfits", docId);

  // 9) Build final 2.0 payload
  const nowTs = Timestamp.now();
  const payload = {
    // 2.0 shape
    name,
    tags,
    season,
    items,
    confidence,       // 0..100
    createdAt: nowTs, // server-friendly ordering
    createdAtISO: new Date().toISOString(),

    // de-dup
    hash,

    // optional schema marker for future migrations
    schemaVersion: 2,
  };

  // 10) Write (idempotent across identical outfits)
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      // Someone else might have written it after our duplicate query step; just return the id.
      return docId;
    }

    await setDoc(ref, payload, { merge: false });
    return docId;
  } catch (err: any) {
    console.error("[saveOutfit] setDoc failed; attempting random addDoc fallback", {
      uid,
      docId,
      error: String(err?.message || err),
    });

    // 11) Extremely rare: deterministic ID collision write failure — try addDoc just to avoid blocking the user.
    try {
      const added = await addDoc(collection(db, "users", uid, "savedOutfits"), payload);
      return added.id;
    } catch (fallbackErr) {
      console.error("[saveOutfit] addDoc fallback failed:", fallbackErr);
      throw new Error(
        "We couldn’t save this outfit right now. Please check your connection and try again."
      );
    }
  }
}

/* ──────────────────────────────────────────────────────────────────────────
   Named export (optional) if you need the hash elsewhere (e.g., unit tests)
   ────────────────────────────────────────────────────────────────────────── */
export const __internal = { buildOutfitHash, simpleHash, normalizeConfidence };
