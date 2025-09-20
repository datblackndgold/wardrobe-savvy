// src/utils/saveOutfit.ts
import { db, auth } from "../firebase.ts";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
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

/**
 * Builds a stable, deterministic outfit ID so we prevent duplicate saves.
 * NOTE: Not cryptographic; just a consistent key based on item IDs + key fields.
 */
function makeStableOutfitId(outfit: WardrobeItem[]): string {
  const key = outfit
    .map((i) => `${i.id}|${i.category}|${i.color}`)
    .sort() // deterministic regardless of item order in UI
    .join("||");

  // Simple hash (djb2). Fast and works offline in RN without extra deps.
  let hash = 5381;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 33) ^ key.charCodeAt(i);
  }
  // Prefix to keep it readable in Firestore
  return `outfit_${(hash >>> 0).toString(36)}`;
}

/**
 * Checks RevenueCat for Pro status. Falls back to "not pro" on any failure.
 */
async function isUserPro(): Promise<boolean> {
  try {
    // @ts-ignore — Purchases typing can vary by SDK version
    const customerInfo = await Purchases.getCustomerInfo();
    const active = customerInfo?.entitlements?.active || {};
    return Boolean(active["pro"]);
  } catch (err) {
    console.warn("[saveOutfit] Failed to read Purchases.getCustomerInfo()", err);
    return false;
  }
}

/**
 * Validates the outfit payload before saving.
 * Throws with a clear message if anything is off.
 */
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

/**
 * Save outfit to the user's savedOutfits collection.
 * - Prevents duplicates by using a stable ID.
 * - Enforces free tier limit when not Pro.
 * - Adds averageConfidence and server-friendly timestamps.
 * - Returns the saved document ID.
 */
export async function saveOutfitToFavorites(
  outfit: WardrobeItem[]
): Promise<string> {
  // 1) Validate input early (catches many crashes)
  validateOutfit(outfit);

  // 2) Ensure we have an authenticated user
  const user = auth.currentUser;
  if (!user || !user.uid) {
    // Throw a controlled error that UI can catch and show a login prompt/toast
    throw new Error("You must be signed in to save outfits.");
  }
  const uid = user.uid;

  // 3) Check Pro status safely
  const pro = await isUserPro();

  // 4) Enforce free limits (count existing docs only for non-Pro)
  if (!pro) {
    try {
      const snap = await getDocs(collection(db, "users", uid, "savedOutfits"));
      const freeCap =
        typeof FREE_LIMITS?.savedOutfits === "number"
          ? FREE_LIMITS.savedOutfits
          : 1;

      if (snap.size >= freeCap) {
        throw new Error(
          `Free users can save up to ${freeCap} outfits. Upgrade to Pro for unlimited saves.`
        );
      }
    } catch (err) {
      // If counting fails, fail closed with a clear message
      console.error("[saveOutfit] Failed to count existing savedOutfits:", err);
      throw new Error("Unable to check save limits. Please try again.");
    }
  }

  // 5) Compute average confidence (safe)
  const averageConfidence =
    outfit.reduce((sum, item) => sum + (item.confidence ?? 0), 0) /
    (outfit.length || 1);

  // 6) Build a serializable document payload
  //    Strip any unexpected props to avoid Firestore serialization issues.
  const items = outfit.map((i) => ({
    id: String(i.id),
    imageUrl: String(i.imageUrl),
    category: String(i.category),
    color: String(i.color),
    ...(typeof i.confidence === "number" ? { confidence: i.confidence } : {}),
  }));

  const payload = {
    items,
    averageConfidence,
    // Prefer Firestore Timestamp so ordering by time is trivial server-side
    savedAt: Timestamp.now(),
    // Optional: client mirror for UX/debug
    savedAtISO: new Date().toISOString(),
    // Optional: versioning for future migrations
    schemaVersion: 1,
  };

  // 7) Prevent duplicates using a stable ID for this combination of items
  const outfitId = makeStableOutfitId(items);
  const ref = doc(db, "users", uid, "savedOutfits", outfitId);

  try {
    // If it already exists, just return the id (idempotent save)
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return outfitId;
    }

    // Otherwise create it
    await setDoc(ref, payload, { merge: false });
    return outfitId;
  } catch (err: any) {
    console.error("[saveOutfit] Failed to save outfit:", {
      uid,
      outfitId,
      itemCount: items.length,
      error: String(err?.message || err),
    });

    // Fallback: if setDoc somehow fails due to deterministic-ID collisions,
    // allow a one-off addDoc so users aren't blocked (very unlikely with the guard above).
    try {
      const added = await addDoc(
        collection(db, "users", uid, "savedOutfits"),
        payload
      );
      return added.id;
    } catch (fallbackErr) {
      console.error("[saveOutfit] Fallback addDoc also failed:", fallbackErr);
      throw new Error(
        "We couldn’t save this outfit right now. Please check your connection and try again."
      );
    }
  }
}
