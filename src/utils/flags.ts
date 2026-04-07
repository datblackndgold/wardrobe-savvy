import { db } from "../firebase.ts";
import { doc, getDoc } from "firebase/firestore";

export type FeatureFlags = {
  ai_persona_enabled: boolean;
  ai_coach_enabled: boolean;
};

export async function getFeatureFlags(): Promise<FeatureFlags> {
  const snap = await getDoc(doc(db, "config", "features"));
  const d = snap.data() || {};
  return {
    ai_persona_enabled: !!d.ai_persona_enabled,
    ai_coach_enabled: !!d.ai_coach_enabled,
  };
}
