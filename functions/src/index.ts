import {onCall, HttpsError} from "firebase-functions/v2/https";
import {defineSecret} from "firebase-functions/params";
import * as ai from "./ai";

// Declare the secret so Functions injects it at runtime.
// ai.ts reads it from process.env.OPENAI_API_KEY.
const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");

// Callable: analyzeOnboarding
export const analyzeOnboarding = onCall(
  {region: "us-central1", cors: true, secrets: [OPENAI_API_KEY]},
  async (req) => {
    try {
      // Expecting req.data = { answers: Answer[] }
      return await ai.analyzeOnboarding(req.data);
    } catch (err: any) {
      throw new HttpsError(
        "failed-precondition",
        err?.message ?? "persona generation failed"
      );
    }
  }
);

// Callable: embedAnswers
export const embedAnswers = onCall(
  {region: "us-central1", cors: true, secrets: [OPENAI_API_KEY]},
  async (req) => {
    try {
      // Expecting req.data = { answers: Answer[] }
      return await ai.embedAnswers(req.data);
    } catch (err: any) {
      throw new HttpsError(
        "failed-precondition",
        err?.message ?? "embedding failed"
      );
    }
  }
);

// Callable: generateTips
export const generateTips = onCall(
  {region: "us-central1", cors: true, secrets: [OPENAI_API_KEY]},
  async (req) => {
    try {
      // Expecting req.data = { persona: Persona }
      return await ai.generateTips(req.data);
    } catch (err: any) {
      throw new HttpsError(
        "failed-precondition",
        err?.message ?? "tips failed"
      );
    }
  }
);
