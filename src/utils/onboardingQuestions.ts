// src/utils/onboardingQuestions.ts
/**
 * Wardrobe Savvy — Onboarding Questions (10 total)
 * ------------------------------------------------
 * Slimmed-down, high-impact guest onboarding:
 * - 8 core questions
 * - 2 educational “mini-lessons” between questions
 *
 * Types come from: src/types/onboarding.ts
 * - Question["id"] MUST match keys in OnboardingAnswers
 * - We KEEP important IDs like goal_primary, pain_point, wardrobe_size,
 *   plan_frequency, notif_preference for analytics + results.
 */

import type { Question, AnswerKey } from "../types/onboarding";

/* ----------------------------- Shared Option Sets ----------------------------- */

const GOAL_PRIMARY_OPTS = [
  "Look more put-together every day",
  "Upgrade my work/pro outfits",
  "Look better in photos / social media",
  "Date / social life glow up",
  "I just want outfits picked for me",
] as const;

const ASPIRATION_VIBE_OPTS = [
  "Polished",
  "Effortless",
  "Bold",
  "Creative",
  "Cozy",
  "Sophisticated",
] as const;

const WEEK_CONTEXT_OPTS = [
  "Office / corporate",
  "Remote / casual",
  "Student",
  "Home with kids",
  "On my feet most of the day",
] as const;

const PAIN_POINT_OPTS = [
  "I have clothes but nothing goes together",
  "I don’t know what actually looks good on me",
  "Getting dressed takes too long",
  "I feel underdressed or overdressed a lot",
  "I just want someone to tell me what to wear",
] as const;

const COLOR_COMFORT_OPTS = [
  "Mostly neutrals (black, white, gray, navy)",
  "Some color but keep it subtle",
  "I’m down for bold colors when it makes sense",
] as const;

const WARDROBE_SIZE_OPTS = [
  "Too much (feels cluttered)",
  "Just right",
  "Too little (feels limited)",
] as const;

const PLAN_FREQUENCY_OPTS = [
  "Daily",
  "Workdays",
  "Weekends",
  "Trips / events only",
] as const;

const NOTIF_PREF_OPTS = ["Yes", "No"] as const;

/* --------------------------------- Extended type --------------------------------- */

type ExtendedQuestion = Question & {
  /**
   * Short explanation shown under the question:
   * “Why we ask this”.
   */
  reason?: string;

  /**
   * Marks an info-only, educational step.
   * OnboardingQuestionnaireScreen treats this as “no input, just content”.
   */
  kind?: "educational";

  /**
   * Additional body text for educational steps.
   */
  body?: string;
};

/* --------------------------------- Questions --------------------------------- */

const questions: ExtendedQuestion[] = [
  /* ───────────────────── Q1: Main goal (GOALS) ───────────────────── */
  {
    id: "goal_primary" as AnswerKey,
    section: "Goals",
    prompt: "What’s your main style goal right now?",
    type: "single",
    options: [...GOAL_PRIMARY_OPTS],
    required: true,
    reason:
      "This sets the main direction so Wardrobe Savvy focuses on what matters most to you, not random fashion trends.",
  },

  /* ───────────────────── Q2: Aspirational vibe (IDENTITY) ───────────────────── */
  {
    id: "aspiration_vibe" as AnswerKey,
    section: "Identity & Style",
    prompt: "What vibe are you aiming for?",
    type: "chips",
    options: [...ASPIRATION_VIBE_OPTS],
    required: true,
    reason:
      "Your vibe shapes the overall look. This helps Wardrobe Savvy suggest outfits that feel like the future you, not the old you.",
  },

  /* ─────────────── EDU #1: Why outfits matter (EDUCATION) ───────────────
   * NOTE: This is deliberately at index 2 so stepIndex === 2 is educational.
   * That avoids the NumberField stepFallback forcing a numeric input here.
   */
  {
    id: "edu_why_outfits_matter" as AnswerKey,
    section: "Education",
    kind: "educational",
    // `type` is treated as any; screen just checks kind/type for educational.
    type: "info" as any,
    prompt: "Why your outfit actually matters",
    body:
      "People form a first impression in under 7 seconds.\n\n" +
      "Before you say a word, they notice your clothes, how they fit, and your colors. " +
      "Wardrobe Savvy uses your answers to quietly say: “I’ve got my life together” without you overthinking it every morning.",
    required: false,
  },

  /* ───────────────────── Q3: Lifestyle context ───────────────────── */
  {
    id: "week_context" as AnswerKey,
    section: "Lifestyle",
    prompt: "Where do you spend most of your week?",
    type: "single",
    options: [...WEEK_CONTEXT_OPTS],
    required: true,
    reason:
      "Your outfits have to work in your real life. This keeps suggestions realistic for your daily environment, not just ‘Instagram nice’.",
  },

  /* ───────────────────── Q4: Wardrobe pain point ───────────────────── */
  {
    id: "pain_point" as AnswerKey,
    section: "Lifestyle",
    prompt: "What frustrates you most about your wardrobe right now?",
    type: "single",
    options: [...PAIN_POINT_OPTS],
    required: true,
    reason:
      "This tells Wardrobe Savvy which problem to fix first so your recommendations feel useful immediately, not generic.",
  },

  /* ─────────────── EDU #2: Decision fatigue (EDUCATION) ─────────────── */
  {
    id: "edu_decision_fatigue" as AnswerKey,
    section: "Education",
    kind: "educational",
    type: "info" as any,
    prompt: "The real problem isn’t clothes. It’s decision fatigue.",
    body:
      "Most people already own enough clothes—but they wear the same 5–7 pieces on repeat.\n\n" +
      "Wardrobe Savvy’s goal is to use what you already have, show combinations you’d never think of, " +
      "and save you 10–15 minutes every morning deciding what to wear.",
    required: false,
  },

  /* ───────────────────── Q5: Color comfort ───────────────────── */
  {
    id: "color_comfort" as AnswerKey,
    section: "Identity & Style",
    prompt: "How do you feel about color in your outfits?",
    type: "single",
    options: [...COLOR_COMFORT_OPTS],
    required: true,
    reason:
      "We won’t push loud colors on someone who loves neutrals. This tells Wardrobe Savvy how brave we can be with color in your outfits.",
  },

  /* ───────────────────── Q6: Wardrobe size ───────────────────── */
  {
    id: "wardrobe_size" as AnswerKey,
    section: "Closet",
    prompt: "How does your wardrobe feel overall?",
    type: "single",
    options: [...WARDROBE_SIZE_OPTS],
    required: true,
    reason:
      "Knowing whether your closet feels cluttered or limited helps tailor advice: more re-mixing vs. more smart additions.",
  },

  /* ───────────────────── Q7: Planning frequency ───────────────────── */
  {
    id: "plan_frequency" as AnswerKey,
    section: "Planning",
    prompt: "How often should we help you plan outfits?",
    type: "single",
    options: [...PLAN_FREQUENCY_OPTS],
    required: true,
    reason:
      "This controls how often Wardrobe Savvy nudges you with outfit planning so it fits your routine instead of annoying you.",
  },

  /* ───────────────────── Q8: Notification preference ───────────────────── */
  {
    id: "notif_preference" as AnswerKey,
    section: "Planning",
    prompt: "Do you want daily outfit reminders?",
    type: "single",
    options: [...NOTIF_PREF_OPTS],
    required: true,
    reason:
      "Some people love gentle reminders, others don’t. This helps us decide whether to suggest notifications later.",
  },
];

/* ------------------------------- Utilities ---------------------------------- */

/**
 * Returns the index for a given answer key (ID), or -1 if not found.
 * Still safe to call with older IDs; removed ones will just return -1.
 */
export function getQuestionIndexById(id: AnswerKey): number {
  return questions.findIndex((q) => q.id === id);
}

/**
 * Convenience: total number of questions (10).
 */
export const ONBOARDING_TOTAL_QUESTIONS = questions.length;

/* --------------------------------- Export ----------------------------------- */

export default questions;
