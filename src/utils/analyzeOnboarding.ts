// src/utils/analyzeOnboarding.ts
/**
 * Wardrobe Savvy — Rule-based Onboarding Analysis
 * ------------------------------------------------
 * Maps 23 onboarding answers → a single persona from PERSONAS.
 * - Transparent, editable scoring (no network calls)
 * - Tie-breakers that reflect dress code & color comfort
 * - Benefits tailored from time_spent_weekly and goals
 * - Palette hint nudged from color preference (Neutrals/Warm/Vivid)
 *
 * Returns: { persona }
 *
 * If you later add an AI version, keep the same return shape:
 *   export async function analyzeWithAI(answers): Promise<{ persona: OnboardingPersona }>
 */

import type { OnboardingAnswers, OnboardingPersona } from "../types/onboarding";
import {
  PERSONAS,
  getPersona,
  paletteFromPreference,
  defaultPersonaKey,
} from "./onboardingPersona";

/* -------------------------------------------------------------------------- */
/* Axes & Weights                                                             */
/* -------------------------------------------------------------------------- */

type Axes =
  | "minimalist"        // clean, neutral capsule
  | "professional"      // office/client-ready
  | "bold"              // color-forward, expressive
  | "athleisure"        // sporty comfort
  | "event"             // occasion-optimized
  | "generalist";       // smart casual daily

type ScoreMap = Record<Axes, number>;

const BASE_SCORES: ScoreMap = {
  minimalist: 0,
  professional: 0,
  bold: 0,
  athleisure: 0,
  event: 0,
  generalist: 0,
};

// Weighted contributions. Tweak freely.
const WEIGHT = {
  // Style identity
  style_words: {
    Minimalist: { minimalist: 3 },
    Classic: { professional: 2, generalist: 1 },
    Business: { professional: 3 },
    Trendy: { bold: 2, generalist: 1 },
    Street: { bold: 2, athleisure: 1 },
    Sporty: { athleisure: 3 },
    Preppy: { professional: 2, generalist: 1 },
    Boho: { bold: 2 },
  } as Record<string, Partial<ScoreMap>>,

  aspiration_vibe: {
    Polished: { professional: 2, minimalist: 1 },
    Effortless: { minimalist: 2, generalist: 1, athleisure: 1 },
    Bold: { bold: 3 },
    Creative: { bold: 2, generalist: 1 },
    Cozy: { athleisure: 2, generalist: 1 },
    Sophisticated: { professional: 2, minimalist: 1 },
  } as Record<string, Partial<ScoreMap>>,

  // Lifestyle
  week_context: {
    Office: { professional: 3, generalist: 1 },
    Home: { generalist: 2, minimalist: 1 },
    Gym: { athleisure: 3 },
    Travel: { event: 2, generalist: 1 },
    Nightlife: { event: 3, bold: 1 },
    School: { generalist: 2 },
  } as Record<string, Partial<ScoreMap>>,

  dress_code: {
    Casual: { generalist: 2, athleisure: 1 },
    "Smart casual": { generalist: 3, professional: 1 },
    "Business casual": { professional: 3, minimalist: 1 },
    "Business formal": { professional: 4 },
    Athletic: { athleisure: 4 },
  } as Record<string, Partial<ScoreMap>>,

  activities: {
    Meetings: { professional: 2 },
    Commute: { generalist: 1, minimalist: 1 },
    Events: { event: 3 },
    Gym: { athleisure: 3 },
    Errands: { generalist: 2 },
    Dates: { event: 2, bold: 1 },
  } as Record<string, Partial<ScoreMap>>,

  // Goals & pain points
  goal_primary: {
    "Improve style": { generalist: 1, minimalist: 1, professional: 1 },
    "Save time": { minimalist: 2, generalist: 1 },
    "Reduce closet clutter": { minimalist: 3 },
    "Pack smarter": { event: 2, minimalist: 1 },
    "Shop smarter": { minimalist: 1, professional: 1, generalist: 1 },
  } as Record<string, Partial<ScoreMap>>,

  goal_secondary: {
    "Confidence boost": { bold: 1, professional: 1 },
    "New job wardrobe": { professional: 3 },
    "Capsule closet": { minimalist: 3 },
    "Event outfits": { event: 3 },
    "Sustainable choices": { minimalist: 2 },
  } as Record<string, Partial<ScoreMap>>,

  pain_point: {
    "Nothing to wear": { minimalist: 2, generalist: 1 },
    "Outfit repeating": { bold: 1, event: 1 },
    "Color matching": { minimalist: 1, professional: 1 },
    "Closet chaos": { minimalist: 3 },
    "Shopping regret": { minimalist: 2, professional: 1 },
  } as Record<string, Partial<ScoreMap>>,

  // Color / expression
  color_comfort: {
    Neutrals: { minimalist: 2, professional: 1, generalist: 1 },
    "Some color": { generalist: 1, bold: 1 },
    "Love color": { bold: 3 },
  } as Record<string, Partial<ScoreMap>>,

  // Habits
  repeat_outfits: {
    Often: { minimalist: 1, professional: 1 },
    Sometimes: { generalist: 1 },
    Rarely: { bold: 1, event: 1 },
  } as Record<string, Partial<ScoreMap>>,

  // Budget/closet size can hint at minimalism vs. exploration
  wardrobe_size: {
    "Too much": { minimalist: 2 },
    "Just right": {},
    "Too little": { generalist: 1, bold: 1 },
  } as Record<string, Partial<ScoreMap>>,
};

/* -------------------------------------------------------------------------- */
/* Scoring engine                                                             */
/* -------------------------------------------------------------------------- */

function addScore(scores: ScoreMap, partial?: Partial<ScoreMap>) {
  if (!partial) return;
  for (const k of Object.keys(partial) as Array<keyof ScoreMap>) {
    scores[k] += partial[k] ?? 0;
  }
}

function scoreFromArray<T extends string>(
  scores: ScoreMap,
  selected: readonly string[] | string[] | undefined,
  table: Record<string, Partial<ScoreMap>>
) {
  if (!selected || !Array.isArray(selected)) return;
  for (const v of selected) {
    if (table[v]) addScore(scores, table[v]);
  }
}

function scoreFromSingle(
  scores: ScoreMap,
  selected: string | undefined,
  table: Record<string, Partial<ScoreMap>>
) {
  if (!selected) return;
  if (table[selected]) addScore(scores, table[selected]);
}

function computeScores(a: OnboardingAnswers): ScoreMap {
  const s: ScoreMap = { ...BASE_SCORES };

  // Style identity
  scoreFromArray(s, a.style_words, WEIGHT.style_words);
  scoreFromArray(s, a.aspiration_vibe, WEIGHT.aspiration_vibe);

  // Lifestyle
  scoreFromArray(s, a.week_context, WEIGHT.week_context);
  scoreFromSingle(s, a.dress_code, WEIGHT.dress_code);
  scoreFromArray(s, a.activities, WEIGHT.activities);

  // Goals & pains
  scoreFromSingle(s, a.goal_primary, WEIGHT.goal_primary);
  scoreFromArray(s, a.goal_secondary, WEIGHT.goal_secondary);
  scoreFromArray(s, a.pain_point, WEIGHT.pain_point);

  // Color / expression
  scoreFromSingle(s, a.color_comfort, WEIGHT.color_comfort);

  // Habits
  scoreFromSingle(s, a.repeat_outfits, WEIGHT.repeat_outfits);

  // Closet size
  scoreFromSingle(s, a.wardrobe_size, WEIGHT.wardrobe_size);

  // Small nudge from dress code to break ties (already counted but we boost again)
  if (a.dress_code === "Business formal") s.professional += 1;
  if (a.dress_code === "Athletic") s.athleisure += 1;

  // Mild climate nudges (optional): cold→minimal layers; nightlife→event handled above
  // You can expand with more climate-aware logic later.

  return s;
}

/* -------------------------------------------------------------------------- */
/* Persona selection & tailoring                                              */
/* -------------------------------------------------------------------------- */

function pickPersonaKey(scores: ScoreMap, a: OnboardingAnswers): keyof typeof PERSONAS {
  // Sort by score desc
  const entries = Object.entries(scores) as Array<[Axes, number]>;
  entries.sort(([, av], [, bv]) => bv - av);
  const [topAxis, topScore] = entries[0];

  // If obviously dominant, pick immediately
  if (topScore >= (entries[1]?.[1] ?? 0) + 2) {
    return axisToPersona(topAxis);
  }

  // Tie-breakers: use dress code, color comfort, and primary goal
  switch (a.dress_code) {
    case "Business formal":
    case "Business casual":
      return "polished_professional";
    case "Athletic":
      return "athleisure_ace";
    case "Smart casual":
      // fall through to color comfort / goals
      break;
    default:
      break;
  }

  if (a.color_comfort === "Love color") return "bold_creative";
  if (a.goal_primary === "Reduce closet clutter") return "modern_minimalist";
  if (a.goal_secondary?.includes("Capsule closet")) return "modern_minimalist";
  if (a.goal_secondary?.includes("Event outfits")) return "event_ready";

  // Fallback to the actual top axis mapping
  return axisToPersona(topAxis);
}

function axisToPersona(axis: Axes): keyof typeof PERSONAS {
  switch (axis) {
    case "minimalist": return "modern_minimalist";
    case "professional": return "polished_professional";
    case "bold": return "bold_creative";
    case "athleisure": return "athleisure_ace";
    case "event": return "event_ready";
    case "generalist": default: return "smart_casual_generalist";
  }
}

function tailoredBenefits(a: OnboardingAnswers, baseBenefits: string[]): string[] {
  const out: string[] = [...baseBenefits];

  // Time savings (based on weekly time spent choosing outfits)
  const hrs = Math.max(0, Math.min(20, a.time_spent_weekly ?? 0));
  if (hrs >= 6) out.unshift(`Save ~${Math.round(hrs / 2)} hrs/week deciding outfits`);
  else if (hrs >= 2) out.unshift(`Save ~${Math.max(1, Math.round(hrs / 2))} hrs/week on outfits`);

  // Goal-specific push
  if (a.goal_primary === "Pack smarter" || a.week_context?.includes("Travel")) {
    out.push("Pack in minutes with travel capsules");
  }
  if (a.goal_primary === "Reduce closet clutter" || a.wardrobe_size === "Too much") {
    out.push("Smaller closet, better outfits");
  }
  if (a.goal_secondary?.includes("New job wardrobe")) {
    out.push("Confident first-week looks");
  }

  // De-duplicate while preserving order
  const seen = new Set<string>();
  return out.filter((b) => (seen.has(b) ? false : (seen.add(b), true))).slice(0, 4);
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Analyze answers with rule-based logic and return a persona.
 * @returns { persona: OnboardingPersona }
 */
export function analyzeOnboarding(answers: OnboardingAnswers): { persona: OnboardingPersona } {
  try {
    const scores = computeScores(answers);
    const key = pickPersonaKey(scores, answers);

    // Start from catalog persona
    const base = getPersona(key);

    // Tailor palette hint from color preference
    const palette = paletteFromPreference(answers.color_comfort);

    // Tailor benefits from time + goals
    const benefits = tailoredBenefits(answers, base.benefits);

    // Return a **copy** (do not mutate PERSONAS)
    const persona: OnboardingPersona = {
      ...base,
      colorPaletteHint: palette ?? base.colorPaletteHint,
      benefits,
    };

    return { persona };
  } catch {
    // In case anything goes wrong, return a safe default persona
    return { persona: getPersona(defaultPersonaKey) };
  }
}

/**
 * Optional: Debug helper to surface per-axis scores for QA or analytics.
 * Do NOT ship raw answers to analytics—only aggregate/derived data.
 */
export function analyzeOnboardingDebug(answers: OnboardingAnswers) {
  const scores = computeScores(answers);
  const chosen = pickPersonaKey(scores, answers);
  return { scores, chosen };
}

/* -------------------------------------------------------------------------- */
/* (Future) AI integration placeholder                                        */
/* -------------------------------------------------------------------------- */
/**
 * If you later add Firebase Functions or an API call for AI analysis, keep
 * the same return shape, and fallback to `analyzeOnboarding` on failure.
 *
 * Example:
 * export async function analyzeWithAI(answers: OnboardingAnswers) {
 *   try {
 *     const res = await api.aiAnalyzeOnboarding(answers);
 *     return res; // { persona }
 *   } catch {
 *     return analyzeOnboarding(answers);
 *   }
 * }
 */
