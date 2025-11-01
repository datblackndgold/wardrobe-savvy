// src/types/onboarding.ts
/**
 * Wardrobe Savvy — Onboarding Type Definitions
 * --------------------------------------------
 * Central TS types used by:
 *  - src/hooks/usePersistedAnswers.ts
 *  - src/utils/analyzeOnboarding.ts
 *  - src/screens/Onboarding/*.tsx
 *  - Firestore (users/{uid}/meta/onboarding)
 *
 * ⚙️ Version: 1
 */

import type { Timestamp } from "firebase/firestore";

//
// 🔸 1) Core Answer Types (23-question form)
//
export interface OnboardingAnswers {
  // --- Goals ---
  goal_primary?: string;               // "Improve style"
  goal_secondary?: string[];           // ["Confidence boost", "Capsule closet"]
  time_spent_weekly?: number;          // 0–10 hours
  pain_point?: string[];               // ["Nothing to wear", "Color matching"]
  deadline?: string;                   // "New job"

  // --- Identity & Style ---
  style_words?: string[];              // ["Minimalist", "Classic"]
  aspiration_vibe?: string[];          // ["Polished", "Effortless"]
  color_comfort?: "Neutrals" | "Some color" | "Love color";
  fit_focus?: string[];                // ["Shoulders", "Waist"]
  skin_tone_known?: "Yes warm" | "Yes cool" | "Yes neutral" | "Unsure";
  body_type?: string;                  // "Mesomorph"

  // --- Lifestyle ---
  week_context?: string[];             // ["Office", "Gym"]
  dress_code?: string;                 // "Smart casual"
  climate?: string;                    // "Mild"
  activities?: string[];               // ["Meetings", "Commute", "Dates"]
  repeat_outfits?: "Often" | "Sometimes" | "Rarely";

  // --- Closet & Budget ---
  wardrobe_size?: "Too much" | "Just right" | "Too little";
  declutter_readiness?: "Yes" | "Maybe later" | "No";
  monthly_fashion_spend?: number;      // e.g. 150
  shopping_style?: string;             // "Premium quality"

  // --- Commitment & Notifications ---
  plan_frequency?: string;             // "Daily" | "Weekends" | etc.
  notif_preference?: "Yes" | "No";
  email_optin?: "Yes" | "No";

  // --- Metadata ---
  startedAt?: number;                  // timestamp (ms)
  completedAt?: number;                // timestamp (ms)
  version?: number;                    // onboarding schema version
}

//
// 🔸 2) Persona Type (computed from answers or AI)
//
export interface OnboardingPersona {
  key: string;                         // unique ID like "modern_minimalist"
  title: string;                       // e.g. "Modern Minimalist"
  summary: string;                     // 2–3 sentence overview
  colorPaletteHint: "Neutrals" | "Warm" | "Cool" | "Vivid";
  quickWins: string[];                 // 3–6 short imperative actions
  benefits: string[];                  // 1–4 concise outcome lines
}

//
// 🔸 3) AI / Embeddings (optional)
//
export interface AIPersonaResponse {
  persona: OnboardingPersona;
}

export interface AIEmbeddingResponse {
  vector: number[];
}

export interface AITipsResponse {
  tips: string[];
}

//
// 🔸 4) Firestore Document Shapes
//
export interface OnboardingDocument {
  version: number;
  completedAt: Timestamp | Date | number; // supports client/server reads
  persona: OnboardingPersona;
  answers: OnboardingAnswers;
  aiVector?: number[];                    // optional embedding vector
}

export interface TutorialDocument {
  version: number;
  completedAt: Timestamp | Date | number;
}

//
// 🔸 5) Utility Types
//
export type AnswerKey = keyof OnboardingAnswers;

export type QuestionType =
  | "single"
  | "multi"
  | "chips"
  | "slider"
  | "shortText";

export interface Question {
  id: AnswerKey;
  section: string;                       // e.g. "Goals"
  prompt: string;
  type: QuestionType;
  options?: string[];
  min?: number;
  max?: number;
  required?: boolean;
}

//
// 🔸 6) Onboarding Context (runtime convenience)
//    - Strongly types updateAnswer to avoid `any`
//
export interface OnboardingContextState {
  answers: OnboardingAnswers;
  step: number;
  updateAnswer: <K extends AnswerKey>(id: K, value: OnboardingAnswers[K]) => void;
  goToStep: (step: number) => void;
}

//
// ✅ Constants & Re-exports
//
export const ONBOARDING_SCHEMA_VERSION = 1;

export type {
  OnboardingAnswers as Answers,
  OnboardingPersona as Persona,
  OnboardingDocument as FirestoreOnboardingDoc,
};
