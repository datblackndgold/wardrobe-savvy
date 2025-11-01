// src/utils/saveOnboarding.ts
/**
 * Save / load onboarding data for Wardrobe Savvy.
 *
 * Writes to: users/{uid}/meta/onboarding
 */
import app from "../firebase.ts";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";

import type {
  OnboardingAnswers,
  OnboardingPersona,
  OnboardingDocument,
} from "../types/onboarding.ts";
import { ONBOARDING_SCHEMA_VERSION } from "../types/onboarding.ts";

import {
  aiAnalyzeOnboarding,
  aiEmbedAnswers,
} from "../api/ai.ts";
import type { Persona as CloudPersona, Answer as CFAnswer } from "../api/ai.ts";

const db = getFirestore(app);

function requireUid(): string {
  const uid = getAuth(app).currentUser?.uid;
  if (!uid) {
    throw new Error(
      "No authenticated user. Ensure the user is logged in before saving onboarding."
    );
  }
  return uid;
}

function onboardingRef(uid: string) {
  return doc(db, "users", uid, "meta", "onboarding");
}

/**
 * Map the Cloud Function Persona -> OnboardingPersona shape used in the app.
 * Cloud persona: { name, summary, stylePillars[], colorStrategy, shoppingGuidance, cadence }
 * App persona:   { key, title, summary, colorPaletteHint, quickWins[], benefits[] }
 */
function mapCloudPersona(p: CloudPersona): OnboardingPersona {
  const key =
    p.name
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "") || "ai_stylist";

  const colorStrategy = (p.colorStrategy || "").toLowerCase();
  let colorPaletteHint: OnboardingPersona["colorPaletteHint"] = "Neutrals";
  if (colorStrategy.includes("warm")) colorPaletteHint = "Warm";
  else if (colorStrategy.includes("cool")) colorPaletteHint = "Cool";
  else if (
    colorStrategy.includes("vivid") ||
    colorStrategy.includes("bold") ||
    colorStrategy.includes("color")
  )
    colorPaletteHint = "Vivid";

  const quickWins =
    Array.isArray(p.stylePillars) && p.stylePillars.length
      ? p.stylePillars.slice(0, 6)
      : ["Audit closet", "Define go-to fits", "Plan weekly looks"];

  const benefits = [
    p.shoppingGuidance || "Shop intentionally with a focused list.",
    p.cadence ? `Style cadence: ${p.cadence}.` : "Sustainable style habits.",
  ].filter(Boolean) as string[];

  return {
    key,
    title: p.name,
    summary: p.summary,
    colorPaletteHint,
    quickWins,
    benefits,
  };
}

/** Humanize a snake_case key for the `question` field if we don't have copy. */
function humanizeKey(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Normalize any onboarding answer value into a string for embeddings. */
function valueToString(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/**
 * Convert the structured OnboardingAnswers object into the array of
 * { id, question, answer } that the Cloud Functions expect.
 * We omit meta fields like startedAt/completedAt/version.
 */
function toAnswerList(answers: OnboardingAnswers): CFAnswer[] {
  const meta = new Set<keyof OnboardingAnswers>([
    "startedAt",
    "completedAt",
    "version",
  ]);

  const out: CFAnswer[] = [];

  (Object.entries(answers) as [keyof OnboardingAnswers, unknown][])
    .filter(([k, v]) => !meta.has(k) && v !== undefined)
    .forEach(([k, v]) => {
      const id = String(k);
      out.push({
        id,
        question: humanizeKey(id),
        answer: valueToString(v),
      });
    });

  return out;
}

/**
 * Save a draft (partial answers). Does not run AI.
 * Useful between steps so users don't lose progress.
 */
export async function saveOnboardingDraft(
  answers: OnboardingAnswers
): Promise<void> {
  const uid = requireUid();
  const ref = onboardingRef(uid);

  // Merge keeps any previously computed persona/vector if they exist
  await setDoc(
    ref,
    {
      version: ONBOARDING_SCHEMA_VERSION,
      answers,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Finalize onboarding:
 *  1) Convert answers -> CF Answer[]
 *  2) Call analyzeOnboarding (persona)
 *  3) Call embedAnswers (vector)
 *  4) Persist everything atomically
 *  5) Return the stored document
 */
export async function finalizeOnboarding(
  answers: OnboardingAnswers
): Promise<OnboardingDocument> {
  const uid = requireUid();
  const ref = onboardingRef(uid);

  const answerList = toAnswerList(answers);

  // Run AI in parallel
  const [{ persona: cloudPersona }, { vector }] = await Promise.all([
    aiAnalyzeOnboarding(answerList),
    aiEmbedAnswers(answerList),
  ]);

  const persona = mapCloudPersona(cloudPersona);

  // Write to Firestore
  await setDoc(
    ref,
    {
      version: ONBOARDING_SCHEMA_VERSION,
      completedAt: serverTimestamp(),
      persona,
      answers,
      aiVector: vector,
    },
    { merge: true }
  );

  // Read back once to get resolved timestamps
  const snap = await getDoc(ref);
  const data = snap.data();

  const completedAt =
    (data?.completedAt instanceof Timestamp && data.completedAt) ||
    (typeof data?.completedAt === "number" && data.completedAt) ||
    Date.now();

  const docOut: OnboardingDocument = {
    version: (data?.version as number) ?? ONBOARDING_SCHEMA_VERSION,
    completedAt,
    persona: (data?.persona as OnboardingPersona) ?? persona,
    answers: (data?.answers as OnboardingAnswers) ?? answers,
    aiVector: (data?.aiVector as number[]) ?? vector,
  };

  return docOut;
}

/** Fetch the onboarding document if it exists. */
export async function getOnboardingDoc(): Promise<OnboardingDocument | null> {
  const uid = requireUid();
  const ref = onboardingRef(uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;

  const data = snap.data();
  const completedAt =
    (data?.completedAt instanceof Timestamp && data.completedAt) ||
    (typeof data?.completedAt === "number" && data.completedAt) ||
    Date.now();

  return {
    version: (data?.version as number) ?? ONBOARDING_SCHEMA_VERSION,
    completedAt,
    persona: data?.persona as OnboardingPersona,
    answers: data?.answers as OnboardingAnswers,
    aiVector: (data?.aiVector as number[]) ?? undefined,
  };
}
