// src/constants/prolimits.ts

/**
 * Type definition for usage limits across features.
 * This ensures FREE_LIMITS and PRO_LIMITS always stay consistent.
 */
export type Limits = {
  wardrobeItems: number;      // Max wardrobe items a user can add
  favorites: number;          // Max favorite items or outfits
  savedOutfits: number;       // Max saved outfits
  planner: number;            // Max calendar/planner entries
  insightUnderused: number;   // Max underused items shown in insights

  // ✅ Virtual Try-On controls
  virtualTryOnEnabled: boolean;            // Can user access Try-On at all?
  virtualTryOnMaxItemsPerTryOn: number;    // Max overlays allowed per Try-On
  virtualTryOnCanGenerateCutouts: boolean; // Can user generate PNG cutouts?
  virtualTryOnSavesPerDay: number;         // Optional (future): limit saves/day
};

/**
 * Limits for free-tier users.
 * Adjust these values if you want to give free users more or less access.
 */
export const FREE_LIMITS: Limits = {
  wardrobeItems: 20,
  favorites: 3,
  savedOutfits: 2,
  planner: 2,
  insightUnderused: 3,

  // ✅ FREE: locked (change to true if you ever want a limited free preview)
  virtualTryOnEnabled: false,
  virtualTryOnMaxItemsPerTryOn: 1,
  virtualTryOnCanGenerateCutouts: false,
  virtualTryOnSavesPerDay: 0,
};

/**
 * Limits for Pro-tier users.
 * `Infinity` means no restriction.
 */
export const PRO_LIMITS: Limits = {
  wardrobeItems: Infinity,
  favorites: Infinity,
  savedOutfits: Infinity,
  planner: Infinity,
  insightUnderused: Infinity,

  // ✅ PRO: full access
  virtualTryOnEnabled: true,
  virtualTryOnMaxItemsPerTryOn: 5,      // keep 5 for performance/UI sanity
  virtualTryOnCanGenerateCutouts: true,
  virtualTryOnSavesPerDay: Infinity,
};

/**
 * Map of all tiers for easy extension (e.g., add Premium later).
 */
export const LIMITS: Record<"free" | "pro", Limits> = {
  free: FREE_LIMITS,
  pro: PRO_LIMITS,
};

/**
 * Helper to get limits based on subscription status.
 * @param isPro - Whether the user has Pro
 * @returns The corresponding limits object
 */
export function getLimits(isPro: boolean): Limits {
  return isPro ? LIMITS.pro : LIMITS.free;
}
