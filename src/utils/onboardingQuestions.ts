// src/utils/onboardingQuestions.ts
/**
 * Wardrobe Savvy — Onboarding Questions (23 total)
 * ------------------------------------------------
 * Source of truth for the invested onboarding questionnaire.
 *
 * Types come from: src/types/onboarding.ts
 * - Question["id"] MUST match keys in OnboardingAnswers
 * - Keep IDs stable to avoid breaking persistence/analytics
 */

import type { Question, AnswerKey } from "../types/onboarding";

/* ----------------------------- Shared Option Sets ----------------------------- */

const GOAL_PRIMARY_OPTS = [
  "Improve style",
  "Save time",
  "Reduce closet clutter",
  "Pack smarter",
  "Shop smarter",
] as const;

const GOAL_SECONDARY_OPTS = [
  "Confidence boost",
  "New job wardrobe",
  "Capsule closet",
  "Event outfits",
  "Sustainable choices",
] as const;

const PAIN_POINT_OPTS = [
  "Nothing to wear",
  "Outfit repeating",
  "Color matching",
  "Closet chaos",
  "Shopping regret",
] as const;

const DEADLINE_OPTS = [
  "No",
  "Work trip",
  "Wedding/event",
  "New job",
  "Season change",
] as const;

const STYLE_WORDS_OPTS = [
  "Minimalist",
  "Classic",
  "Street",
  "Sporty",
  "Preppy",
  "Boho",
  "Trendy",
  "Business",
] as const;

const ASPIRATION_VIBE_OPTS = [
  "Polished",
  "Effortless",
  "Bold",
  "Creative",
  "Cozy",
  "Sophisticated",
] as const;

const COLOR_COMFORT_OPTS = ["Neutrals", "Some color", "Love color"] as const;

const FIT_FOCUS_OPTS = ["Shoulders", "Chest", "Waist", "Legs", "Comfort first"] as const;

const SKIN_TONE_KNOWN_OPTS = ["Yes warm", "Yes cool", "Yes neutral", "Unsure"] as const;

// If you have canonical body types in ProfileSetup, mirror them here
const BODY_TYPE_OPTS = ["Ectomorph", "Mesomorph", "Endomorph"] as const;

const WEEK_CONTEXT_OPTS = ["Office", "Home", "Gym", "Travel", "Nightlife", "School"] as const;

const DRESS_CODE_OPTS = [
  "Casual",
  "Smart casual",
  "Business casual",
  "Business formal",
  "Athletic",
] as const;

const CLIMATE_OPTS = ["Hot", "Mild", "Cold", "Seasonal swings"] as const;

const ACTIVITIES_OPTS = ["Meetings", "Commute", "Events", "Gym", "Errands", "Dates"] as const;

const REPEAT_OUTFITS_OPTS = ["Often", "Sometimes", "Rarely"] as const;

const WARDROBE_SIZE_OPTS = ["Too much", "Just right", "Too little"] as const;

const DECLUTTER_OPTS = ["Yes", "Maybe later", "No"] as const;

const SHOPPING_STYLE_OPTS = ["Bargain hunter", "Occasional splurges", "Premium quality", "Trend cycles"] as const;

const PLAN_FREQUENCY_OPTS = ["Daily", "Weekends", "Workdays", "Trips only"] as const;

const NOTIF_PREF_OPTS = ["Yes", "No"] as const;

const EMAIL_OPTIN_OPTS = ["Yes", "No"] as const;

/* --------------------------------- Questions --------------------------------- */

const questions: Question[] = [
  /* ----------------------------- A. Goals (5) ----------------------------- */
  {
    id: "goal_primary" as AnswerKey,
    section: "Goals",
    prompt: "What’s your main reason for using Wardrobe Savvy?",
    type: "single",
    options: [...GOAL_PRIMARY_OPTS],
    required: true,
  },
  {
    id: "goal_secondary" as AnswerKey,
    section: "Goals",
    prompt: "Anything else you want to achieve?",
    type: "multi",
    options: [...GOAL_SECONDARY_OPTS],
    required: false,
  },
  {
    id: "time_spent_weekly" as AnswerKey,
    section: "Goals",
    prompt: "How many hours per week do outfits currently cost you?",
    type: "slider",
    min: 0,
    max: 10, // discrete 0–10h; you can scale to 0–20 if desired
    required: false,
  },
  {
    id: "pain_point" as AnswerKey,
    section: "Goals",
    prompt: "What’s your biggest outfit frustration?",
    type: "chips",
    options: [...PAIN_POINT_OPTS],
    required: true,
  },
  {
    id: "deadline" as AnswerKey,
    section: "Goals",
    prompt: "Any upcoming reason or timeline?",
    type: "single",
    options: [...DEADLINE_OPTS],
    required: false,
  },

  /* ----------------------- B. Identity & Style (6) ------------------------ */
  {
    id: "style_words" as AnswerKey,
    section: "Identity & Style",
    prompt: "Which words best fit your current style?",
    type: "chips",
    options: [...STYLE_WORDS_OPTS],
    required: true,
  },
  {
    id: "aspiration_vibe" as AnswerKey,
    section: "Identity & Style",
    prompt: "What vibe are you aiming for?",
    type: "chips",
    options: [...ASPIRATION_VIBE_OPTS],
    required: true,
  },
  {
    id: "color_comfort" as AnswerKey,
    section: "Identity & Style",
    prompt: "What’s your color comfort zone?",
    type: "single",
    options: [...COLOR_COMFORT_OPTS],
    required: true,
  },
  {
    id: "fit_focus" as AnswerKey,
    section: "Identity & Style",
    prompt: "What do you prefer to highlight or prioritize?",
    type: "chips",
    options: [...FIT_FOCUS_OPTS],
    required: false,
  },
  {
    id: "skin_tone_known" as AnswerKey,
    section: "Identity & Style",
    prompt: "Do you know your skin tone undertone?",
    type: "single",
    options: [...SKIN_TONE_KNOWN_OPTS],
    required: false,
  },
  {
    id: "body_type" as AnswerKey,
    section: "Identity & Style",
    prompt: "Which best describes your body type?",
    type: "single",
    options: [...BODY_TYPE_OPTS],
    required: false,
  },

  /* --------------------------- C. Lifestyle (5) --------------------------- */
  {
    id: "week_context" as AnswerKey,
    section: "Lifestyle",
    prompt: "Where do you spend most of your week?",
    type: "multi",
    options: [...WEEK_CONTEXT_OPTS],
    required: true,
  },
  {
    id: "dress_code" as AnswerKey,
    section: "Lifestyle",
    prompt: "What’s your typical dress code?",
    type: "single",
    options: [...DRESS_CODE_OPTS],
    required: true,
  },
  {
    id: "climate" as AnswerKey,
    section: "Lifestyle",
    prompt: "What climate do you usually dress for?",
    type: "single",
    options: [...CLIMATE_OPTS],
    required: true,
  },
  {
    id: "activities" as AnswerKey,
    section: "Lifestyle",
    prompt: "Which activities are frequent in your week?",
    type: "multi",
    options: [...ACTIVITIES_OPTS],
    required: false,
  },
  {
    id: "repeat_outfits" as AnswerKey,
    section: "Lifestyle",
    prompt: "Do you repeat outfits weekly?",
    type: "single",
    options: [...REPEAT_OUTFITS_OPTS],
    required: true,
  },

  /* ---------------------- D. Closet & Budget (4) -------------------------- */
  {
    id: "wardrobe_size" as AnswerKey,
    section: "Closet & Budget",
    prompt: "How does your closet size feel right now?",
    type: "single",
    options: [...WARDROBE_SIZE_OPTS],
    required: true,
  },
  {
    id: "declutter_readiness" as AnswerKey,
    section: "Closet & Budget",
    prompt: "Are you ready to declutter some items?",
    type: "single",
    options: [...DECLUTTER_OPTS],
    required: false,
  },
  {
    id: "monthly_fashion_spend" as AnswerKey,
    section: "Closet & Budget",
    prompt: "About how much do you spend on clothes each month? ($)",
    type: "slider",
    min: 0,
    max: 500, // UI can show $0–$500; clamp/scale as you like
    required: false,
  },
  {
    id: "shopping_style" as AnswerKey,
    section: "Closet & Budget",
    prompt: "Which best describes your shopping style?",
    type: "single",
    options: [...SHOPPING_STYLE_OPTS],
    required: false,
  },

  /* --------------- E. Commitment & Notifications (3) --------------------- */
  {
    id: "plan_frequency" as AnswerKey,
    section: "Commitment",
    prompt: "How often should we help you plan outfits?",
    type: "single",
    options: [...PLAN_FREQUENCY_OPTS],
    required: true,
  },
  {
    id: "notif_preference" as AnswerKey,
    section: "Commitment",
    prompt: "Daily outfit reminders?",
    type: "single",
    options: [...NOTIF_PREF_OPTS],
    required: true,
  },
  {
    id: "email_optin" as AnswerKey,
    section: "Commitment",
    prompt: "Email tips & capsule plans?",
    type: "single",
    options: [...EMAIL_OPTIN_OPTS],
    required: false,
  },
];

/* ------------------------------- Utilities ---------------------------------- */

/**
 * Returns the index for a given answer key (ID), or -1 if not found.
 */
export function getQuestionIndexById(id: AnswerKey): number {
  return questions.findIndex((q) => q.id === id);
}

/**
 * Convenience: total number of questions (23).
 */
export const ONBOARDING_TOTAL_QUESTIONS = questions.length;

/* --------------------------------- Export ----------------------------------- */

export default questions;
