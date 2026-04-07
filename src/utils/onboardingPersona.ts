// src/utils/onboardingPersona.ts
/**
 * Wardrobe Savvy — Persona Catalog
 * --------------------------------
 * Source of truth for style personas used by onboarding analysis.
 *
 * - Keep KEYS STABLE (used in analytics & Firestore).
 * - You can safely edit copy in summary/quickWins/benefits anytime.
 *
 * Usage:
 *   import { PERSONAS, personaKeys, getPersona, defaultPersonaKey } from "./onboardingPersona";
 *   const p = getPersona('modern_minimalist'); // OnboardingPersona
 */

import type { OnboardingPersona } from "../types/onboarding";

/* -------------------------------------------------------------------------- */
/* Persona Catalog (edit copy freely, keep keys stable)                       */
/* -------------------------------------------------------------------------- */

export const PERSONAS: Record<string, OnboardingPersona> = {
  /** Clean lines, neutral colors, versatile staples */
  modern_minimalist: {
    key: "modern_minimalist",
    title: "Modern Minimalist",
    summary:
      "Streamlined silhouettes, neutral palettes, and pieces that mix-and-match effortlessly. Your wardrobe works as hard as you do—subtle, polished, and repeatable.",
    colorPaletteHint: "Neutrals",
    quickWins: [
      "Build a 3-color capsule (black, white, navy).",
      "Add a structured jacket to elevate basics.",
      "Choose 2 premium tees and 1 oxford shirt.",
      "Swap loud sneakers for a clean white pair.",
      "Save 2 go-to outfits to Favorites.",
    ],
    benefits: [
      "Get dressed in under 60 seconds",
      "Fewer decisions, more consistency",
      "High mileage from fewer pieces",
    ],
  },

  /** Office-friendly, client-ready, sharp without being stiff */
  polished_professional: {
    key: "polished_professional",
    title: "Polished Professional",
    summary:
      "Refined staples for offices, meetings, and presentations. Structured layers, elevated fabrics, and quiet details that read ‘prepared’—without trying too hard.",
    colorPaletteHint: "Cool",
    quickWins: [
      "Assemble a meeting-ready look (blazer + trousers).",
      "Upgrade 1 pair of shoes (derby/loafer/ankle boot).",
      "Add 2 iron-free shirts for busy weeks.",
      "Keep a neutral cardigan at your desk.",
      "Pin your weekly rotation to the Calendar.",
    ],
    benefits: [
      "Always client-ready",
      "Effortless weekday rotations",
      "Sharper first impressions",
    ],
  },

  /** Confident color, playful textures, statement pieces */
  bold_creative: {
    key: "bold_creative",
    title: "Bold Creative",
    summary:
      "Color, texture, and playful layering that tells a story. You like standout pieces anchored by smart basics—eye-catching, but intentional.",
    colorPaletteHint: "Vivid",
    quickWins: [
      "Pick one statement layer (overshirt/jacket).",
      "Add 2 color pops you’ll actually wear.",
      "Balance patterns with solid neutrals.",
      "Create 3 ‘statement+base’ outfit combos.",
      "Favorite the top 2 looks for fast reuse.",
    ],
    benefits: [
      "More compliments, less guesswork",
      "Creative looks anchored in wearability",
      "A signature style that feels like you",
    ],
  },

  /** Sport-leaning comfort that still looks put together */
  athleisure_ace: {
    key: "athleisure_ace",
    title: "Athleisure Ace",
    summary:
      "Performance fabrics and effortless layers you can wear anywhere. Gym-to-groceries to casual meetups—comfort meets cohesion.",
    colorPaletteHint: "Warm",
    quickWins: [
      "Add a technical jacket you’ll live in.",
      "Upgrade joggers to a tailored fit.",
      "Pick 2 moisture-wicking tops for rotation.",
      "Set a ‘weekend pack’ as a Saved Outfit.",
      "Enable daily outfit reminders.",
    ],
    benefits: [
      "Always ready, always comfortable",
      "Fewer laundry-day emergencies",
      "Looks put-together without thinking",
    ],
  },

  /** Social calendar optimization—events, dinners, travel */
  event_ready: {
    key: "event_ready",
    title: "Event-Ready",
    summary:
      "Confident, camera-ready looks for dinners, dates, weddings, and trips. A small set of elevated outfits you can reach for without panic.",
    colorPaletteHint: "Cool",
    quickWins: [
      "Save a dressy outfit with shoes & outer layer.",
      "Add a versatile smart-casual shirt or dress.",
      "Upgrade one accessory (belt/watch/bag).",
      "Photograph 3 event looks for your Calendar.",
      "Create a travel capsule for weekend trips.",
    ],
    benefits: [
      "No more last-minute outfit stress",
      "Repeatable, photo-proof looks",
      "Pack in 10 minutes flat",
    ],
  },

  /** Everyday balance—smart casual for real life */
  smart_casual_generalist: {
    key: "smart_casual_generalist",
    title: "Smart Casual Generalist",
    summary:
      "Everyday looks that flex from errands to casual meetings. Clean denim, breathable knits, and one layer that instantly tidies the silhouette.",
    colorPaletteHint: "Neutrals",
    quickWins: [
      "Add a clean pair of straight-fit denim.",
      "Pick a neutral knit or overshirt for layering.",
      "Upgrade everyday sneakers to a tidy pair.",
      "Save 2 weekday and 1 weekend outfit.",
      "Declutter 3 items you never reach for.",
    ],
    benefits: [
      "Reliable outfits for real life",
      "Feel put-together without overdressing",
      "A closet that matches your week",
    ],
  },
};

/* -------------------------------------------------------------------------- */
/* Exposed helpers                                                            */
/* -------------------------------------------------------------------------- */

/** Ordered list of persona keys (for dropdowns or analytics whitelists). */
export const personaKeys = Object.keys(PERSONAS) as Array<keyof typeof PERSONAS>;

/** Default persona key if analysis can’t decide. */
export const defaultPersonaKey: keyof typeof PERSONAS = "smart_casual_generalist";

/** Get a persona by key with a safe fallback. */
export function getPersona(key?: string): OnboardingPersona {
  if (key && PERSONAS[key]) return PERSONAS[key];
  return PERSONAS[defaultPersonaKey];
}

/** Return all personas as a list (useful for pickers). */
export function listPersonas(): OnboardingPersona[] {
  return personaKeys.map((k) => PERSONAS[k]);
}

/**
 * Pick the closest palette hint when you only know neutral/color preference.
 * You can use this during analysis to nudge colorPaletteHint.
 */
export function paletteFromPreference(
  pref?: "Neutrals" | "Some color" | "Love color"
): OnboardingPersona["colorPaletteHint"] {
  if (!pref || pref === "Neutrals") return "Neutrals";
  if (pref === "Some color") return "Warm";
  return "Vivid"; // "Love color"
}

/**
 * Merge/override persona copy at runtime (e.g., for A/B tests or localization).
 * Only merges fields present in the payload; other fields are untouched.
 */
export function overridePersonaCopy(
  key: keyof typeof PERSONAS,
  partial: Partial<Pick<OnboardingPersona, "title" | "summary" | "quickWins" | "benefits" | "colorPaletteHint">>
) {
  const base = PERSONAS[key];
  if (!base) return;
  PERSONAS[key] = {
    ...base,
    ...partial,
    quickWins: partial.quickWins ?? base.quickWins,
    benefits: partial.benefits ?? base.benefits,
    colorPaletteHint: partial.colorPaletteHint ?? base.colorPaletteHint,
  };
}
