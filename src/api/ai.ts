// src/api/ai.ts
import { getFunctions, httpsCallable, connectFunctionsEmulator } from "firebase/functions";
import { Platform } from "react-native";
import app from "../firebase.ts"; // default export per your setup

// ----------------------
// Types
// ----------------------
export type Answer = { id: string; question: string; answer: string };

export type Persona = {
  name: string;
  summary: string;
  stylePillars: string[];
  colorStrategy: string;
  shoppingGuidance: string;
  cadence: string;
};

// ----------------------
// Functions (us-central1)
// ----------------------
const functions = getFunctions(app, "us-central1");

// ----------------------
// Optional: Emulator wiring (Expo Dev only)
//   - EXPO_PUBLIC_ENV should be "development" to enable this
//   - Uses EXPO_PUBLIC_FUNCTIONS_EMULATOR_PORT if provided, else 5001
//   - HOST defaults to localhost (iOS) or 10.0.2.2 (Android)
// ----------------------
const RUNTIME_ENV = String(process.env.EXPO_PUBLIC_ENV || "").toLowerCase();

if (RUNTIME_ENV === "development") {
  const HOST =
    process.env.EXPO_PUBLIC_EMULATOR_HOST ||
    (Platform.OS === "ios" ? "localhost" : "10.0.2.2");
  const PORT = Number(process.env.EXPO_PUBLIC_FUNCTIONS_EMULATOR_PORT || 5001);

  try {
    // Guard against reconnecting after Fast Refresh
    const anyFns = functions as unknown as { __emu_connected__?: boolean };
    if (!anyFns.__emu_connected__) {
      connectFunctionsEmulator(functions, HOST, PORT);
      anyFns.__emu_connected__ = true;
      // console.log(`[Functions] Connected to emulator at ${HOST}:${PORT}`);
    }
  } catch {
    // Swallow errors; safe across Fast Refresh
  }
}

// ----------------------
// Strongly-typed callables
// ----------------------
const analyzeOnboardingFn = httpsCallable<{ answers: Answer[] }, { persona: Persona }>(
  functions,
  "analyzeOnboarding"
);

const embedAnswersFn = httpsCallable<{ answers: Answer[] }, { vector: number[] }>(
  functions,
  "embedAnswers"
);

const generateTipsFn = httpsCallable<{ persona: Persona }, { tips: string[] }>(
  functions,
  "generateTips"
);

// ----------------------
// Public helpers
// ----------------------
/** Call CF: analyzeOnboarding -> { persona } */
export async function aiAnalyzeOnboarding(
  answers: Answer[]
): Promise<{ persona: Persona }> {
  const res = await analyzeOnboardingFn({ answers });
  return res.data;
}

/** Call CF: embedAnswers -> { vector } */
export async function aiEmbedAnswers(
  answers: Answer[]
): Promise<{ vector: number[] }> {
  const res = await embedAnswersFn({ answers });
  return res.data;
}

/** Call CF: generateTips -> { tips } */
export async function aiGenerateTips(
  persona: Persona
): Promise<{ tips: string[] }> {
  const res = await generateTipsFn({ persona });
  return res.data;
}
