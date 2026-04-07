// src/utils/openai.ts
import Constants from "expo-constants";
import OpenAI from "openai";
import { Alert } from "react-native";

/** ---------- Config ---------- */
function getOpenAIApiKey(): string | undefined {
  const c = Constants as any;
  return (
    c.expoConfig?.extra?.OPENAI_API_KEY ||
    c.manifest?.extra?.OPENAI_API_KEY ||
    c.extra?.OPENAI_API_KEY
  );
}

const openaiKey = getOpenAIApiKey();
const EMBEDDING_MODEL = "text-embedding-3-small"; // 1536 dims
const FALLBACK_DIM = 1536; // keep consistent with model above

// Create the client only if we have a key
export const openai = openaiKey
  ? new OpenAI({ apiKey: openaiKey })
  : undefined;

/** ---------- Helpers ---------- */

// Deterministic pseudo-embedding so we never return []
function pseudoEmbedding(text: string, dim = FALLBACK_DIM): number[] {
  const v = new Array(dim).fill(0);
  let a = 2166136261 >>> 0; // FNV-1a seed
  for (let i = 0; i < text.length; i++) {
    a ^= text.charCodeAt(i);
    a = (a * 16777619) >>> 0;
    const i1 = a % dim;
    const i2 = (a >>> 5) % dim;
    const i3 = (a >>> 11) % dim;
    v[i1] += (a & 0xff) / 255;
    v[i2] += ((a >>> 8) & 0xff) / 255;
    v[i3] += ((a >>> 16) & 0xff) / 255;
  }
  // L2 normalize
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

/** ---------- Public API used by matching.ts ---------- */
export async function embedText(text: string): Promise<number[]> {
  // No key? Graceful, offline-friendly fallback.
  if (!openai) {
    return pseudoEmbedding(text);
  }

  try {
    const res = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: text,
    });
    const vec = res?.data?.[0]?.embedding;
    if (Array.isArray(vec) && vec.length > 0) return vec as number[];
    // Unexpected shape → fallback
    return pseudoEmbedding(text);
  } catch (err: any) {
    const msg = String(err?.message || err);
    // Rate limit or quota exhaustion → show a gentle, one-off alert and fallback
    if (msg.includes("429") || msg.toLowerCase().includes("rate")) {
      Alert.alert(
        "Outfit AI is busy",
        "We hit a rate or quota limit. I’ll use a local model for now."
      );
      return pseudoEmbedding(text);
    }
    console.error("❌ OpenAI embedding error:", err);
    // Hard failures still fallback so the app keeps working
    return pseudoEmbedding(text);
  }
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || b.length === 0) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < len; i++) {
    const ai = a[i] ?? 0;
    const bi = b[i] ?? 0;
    dot += ai * bi;
    na += ai * ai;
    nb += bi * bi;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}
