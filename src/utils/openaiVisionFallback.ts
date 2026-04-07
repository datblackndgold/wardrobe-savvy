// src/utils/openaiVisionFallback.ts
// SECURITY FIX:
// - No OpenAI SDK
// - No expo-constants
// - No OPENAI_API_KEY in the client app
// - Calls a Firebase Cloud Function that holds the secret key server-side

import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase.ts";

type OpenAIVisionGuessResponse = {
  guess?: string;
};

export async function askOpenAIVision(base64: string): Promise<string> {
  try {
    if (!base64 || typeof base64 !== "string") return "unknown";

    // Cloud Function name must match your deployed function
    const fn = httpsCallable<{ base64: string }, OpenAIVisionGuessResponse>(
      functions,
      "openaiVisionGuess"
    );

    const res = await fn({ base64 });
    const guess = String(res?.data?.guess ?? "")
      .trim()
      .toLowerCase();

    return guess || "unknown";
  } catch (error: any) {
    console.error(
      "[openaiVisionFallback] openaiVisionGuess failed:",
      error?.message ?? error
    );
    return "unknown";
  }
}
