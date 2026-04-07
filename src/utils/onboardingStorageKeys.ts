// src/utils/onboardingStorageKeys.ts
/**
 * Wardrobe Savvy — Onboarding Storage Keys
 * ----------------------------------------
 * Centralized AsyncStorage keys for the invested onboarding + tutorial flow.
 * Keep version numbers stable unless you are intentionally migrating data.
 */

/** Bump this if you change the stored data shape and plan a migration. */
export const ONBOARDING_STORAGE_VERSION = 1;

/** Prefix helper to keep keys grouped and easy to inspect in dev tools. */
const PFX = `ONBOARDING_V${ONBOARDING_STORAGE_VERSION}`;

/* Core questionnaire */
export const ONBOARDING_VERSION_KEY = `${PFX}_VERSION`;               // stringified number like "1"
export const ONBOARDING_ANSWERS_KEY = `${PFX}_ANSWERS`;               // JSON string of answers object
export const ONBOARDING_STEP_KEY = `${PFX}_STEP`;                     // current 0-based step index
export const ONBOARDING_MAX_STEP_KEY = `${PFX}_MAX_STEP`;             // furthest step reached (for analytics)

/* Timeline */
export const ONBOARDING_STARTED_AT_KEY = `${PFX}_STARTED_AT`;         // ISO string when user first started
export const ONBOARDING_COMPLETED_AT_KEY = `${PFX}_COMPLETED_AT`;     // ISO string when user completed

/* Flags */
export const ONBOARDING_COMPLETED_KEY = `${PFX}_COMPLETED`;           // "true" | "false"
export const ONBOARDING_TUTORIAL_COMPLETED_KEY = `${PFX}_TUTORIAL_DONE`; // "true" | "false"

/**
 * For convenience: list of all keys we may want to clear on “Reset onboarding”.
 * (Useful in dev or when offering a “redo onboarding” UI.)
 */
export const ONBOARDING_ALL_KEYS: string[] = [
  ONBOARDING_VERSION_KEY,
  ONBOARDING_ANSWERS_KEY,
  ONBOARDING_STEP_KEY,
  ONBOARDING_MAX_STEP_KEY,
  ONBOARDING_STARTED_AT_KEY,
  ONBOARDING_COMPLETED_AT_KEY,
  ONBOARDING_COMPLETED_KEY,
  ONBOARDING_TUTORIAL_COMPLETED_KEY,
];

/**
 * If you need a namespaced custom key for experiments, use this helper
 * so it stays consistent with the current version prefix.
 * Example: makeOnboardingKey('AB_TEST_BUCKET') → "ONBOARDING_V1_AB_TEST_BUCKET"
 */
export const makeOnboardingKey = (suffix: string) => `${PFX}_${suffix}`;
