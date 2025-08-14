// src/constants/prolimits.ts

/**
 * Limits for free-tier users.
 * Increase any of these numbers to adjust free access before prompting for upgrade.
 */
export const FREE_LIMITS = {
  wardrobeItems: 20,        // Max wardrobe items a free user can add
  favorites: 3,             // Max favorite items or outfits
  savedOutfits: 2,          // Max saved outfits
  planner: 2,               // Max calendar/planner entries
  insightUnderused: 3,      // Max underused items shown in insights
};

/**
 * Limits for Pro-tier users.
 * Set to Infinity for unrestricted usage.
 */
export const PRO_LIMITS = {
  wardrobeItems: Infinity,  // Unlimited wardrobe items
  favorites: Infinity,      // Unlimited favorites
  savedOutfits: Infinity,   // Unlimited saved outfits
  planner: Infinity,        // Unlimited planner entries
  insightUnderused: Infinity, // Unlimited insights on underused items
};

/**
 * Helper to get limit based on subscription status.
 * @param isPro Whether the user is Pro
 * @returns The limits object
 */
export function getLimits(isPro: boolean) {
  return isPro ? PRO_LIMITS : FREE_LIMITS;
}
