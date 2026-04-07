/* eslint-disable linebreak-style */

import { z } from "zod";

/**
 * ────────────────────────────────────────────────────────────────────────────
 * Types & Schemas (exported so app code can reuse them)
 * ────────────────────────────────────────────────────────────────────────────
 */
export const AnswerSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
});
export type Answer = z.infer<typeof AnswerSchema>;

const AnswersSchema = z.array(AnswerSchema);

export const PersonaSchema = z.object({
  name: z.string(),
  summary: z.string(),
  stylePillars: z.array(z.string()).min(3).max(6),
  colorStrategy: z.string(),
  shoppingGuidance: z.string(),
  cadence: z.string(),
});
export type Persona = z.infer<typeof PersonaSchema>;

/** Minimal OpenAI response shapes */
type OpenAIChatMessage =
  | { role?: string; content?: string | null }
  | null
  | undefined;

type OpenAIChatResponse = {
  choices?: Array<{ message?: OpenAIChatMessage } | undefined>;
};

type OpenAIEmbeddingResponse = {
  data?: Array<{ embedding?: number[] } | undefined>;
};

const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_EMBED_URL = "https://api.openai.com/v1/embeddings";

// Keep a hard timeout so nothing hangs forever
const DEFAULT_TIMEOUT_MS = 15000;

/**
 * ────────────────────────────────────────────────────────────────────────────
 * Helpers (pure, cheap at import time)
 * ────────────────────────────────────────────────────────────────────────────
 */

/** Get API key injected by Functions v2 secrets (or local env for emulator). */
function getOpenAIKey(): string {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (key) return key;

  throw new Error(
    "OPENAI_API_KEY is missing. Make sure the handler declares the " +
      "secret and that it is set in your project or emulator."
  );
}

/** Optional project header passthrough. */
function getProjectHeader(): Record<string, string> | undefined {
  const pid = process.env.OPENAI_PROJECT_ID?.trim();
  return pid ? { "OpenAI-Project": pid } : undefined;
}

/** Join Q/A into a single promptable string. */
function answersToSingleText(answers: z.infer<typeof AnswersSchema>): string {
  return answers.map((a) => `Q:${a.question}\nA:${a.answer}`).join("\n\n");
}

/** If a provider wraps JSON in prose, try to extract the first JSON object. */
function extractFirstJSONObject(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const maybe = text.slice(start, end + 1);
    try {
      return JSON.parse(maybe) as Record<string, unknown>;
    } catch {
      // fall through
    }
  }
  return {};
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

/** POST helper to reduce duplication. */
async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${getOpenAIKey()}`,
    "Content-Type": "application/json",
    ...(getProjectHeader() ?? {}),
  };

  const resp = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    },
    DEFAULT_TIMEOUT_MS
  );

  if (!resp.ok) {
    const t = await resp.text().catch(() => "");
    throw new Error(`${url} -> ${resp.status}: ${t}`);
  }

  return (await resp.json()) as T;
}

/**
 * ────────────────────────────────────────────────────────────────────────────
 * Exported functions (called from onCall handlers in index.ts)
 * ────────────────────────────────────────────────────────────────────────────
 */

/**
 * Create a concise Persona from onboarding answers using JSON schema output.
 * @param data expects { answers: Answer[] }
 * @return { persona: Persona }
 */
export async function analyzeOnboarding(
  data: unknown
): Promise<{ persona: Persona }> {
  const answers = AnswersSchema.parse((data as any)?.answers);
  const inputText = answersToSingleText(answers);

  const systemPrompt =
    "You are a fashion stylist. Produce a concise persona JSON " +
    "that matches the JSON schema. Rules:\n" +
    '- Keep "name" short and brand-friendly.\n' +
    "- Tailor to climate, lifestyle, and body-confidence hints if present.\n" +
    "- Never invent facts not implied by answers.";

  const schema = {
    type: "object",
    properties: {
      name: { type: "string" },
      summary: { type: "string" },
      stylePillars: {
        type: "array",
        items: { type: "string" },
        minItems: 3,
        maxItems: 6,
      },
      colorStrategy: { type: "string" },
      shoppingGuidance: { type: "string" },
      cadence: { type: "string" },
    },
    required: [
      "name",
      "summary",
      "stylePillars",
      "colorStrategy",
      "shoppingGuidance",
      "cadence",
    ],
    additionalProperties: false,
  };

  const dataOut = await postJSON<OpenAIChatResponse>(OPENAI_CHAT_URL, {
    model: "gpt-4o-mini",
    response_format: {
      type: "json_schema",
      json_schema: { name: "Persona", schema },
    },
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content:
          "Onboarding Answers:\n" +
          inputText +
          "\n\nReturn ONLY persona JSON.",
      },
    ],
    temperature: 0.2,
  });

  const jsonStr =
    (dataOut.choices?.[0]?.message?.content as string | undefined) ?? "{}";

  let personaUnknown: unknown;
  try {
    personaUnknown = JSON.parse(jsonStr);
  } catch {
    personaUnknown = extractFirstJSONObject(jsonStr);
  }

  const persona = PersonaSchema.parse(personaUnknown);
  return { persona };
}

/**
 * Embed onboarding answers (deterministic vector length per model).
 * @param data expects { answers: Answer[] }
 * @return { vector: number[] }
 */
export async function embedAnswers(
  data: unknown
): Promise<{ vector: number[] }> {
  const answers = AnswersSchema.parse((data as any)?.answers);
  const inputText = answersToSingleText(answers);

  const out = await postJSON<OpenAIEmbeddingResponse>(OPENAI_EMBED_URL, {
    model: "text-embedding-3-small",
    input: inputText,
  });

  const vector = out.data?.[0]?.embedding ?? [];
  return { vector };
}

/**
 * Generate exactly 3 short actionable tips tailored to a Persona.
 * @param data expects { persona: Persona }
 * @return { tips: string[] } (always length 3)
 */
export async function generateTips(
  data: unknown
): Promise<{ tips: string[] }> {
  const persona = PersonaSchema.parse((data as any)?.persona);

  const systemPrompt =
    "You are a micro-coach. Return exactly 3 short, highly " +
    "actionable outfit/wardrobe tips (max 140 chars each). " +
    "Always respond as JSON matching the provided schema. " +
    "Do not include any extra text—only JSON.";

  const userPrompt =
    "Persona (for context):\n" +
    JSON.stringify(persona, null, 2) +
    "\n\nRules:\n" +
    "- Each tip must be standalone.\n" +
    '- Be concrete (e.g., "Pair navy chinos + white tee + gray bomber").\n' +
    "- Avoid brand names.\n" +
    "Return ONLY JSON.";

  const TipsSchema = {
    type: "object",
    properties: {
      tips: {
        type: "array",
        items: { type: "string" },
        minItems: 3,
        maxItems: 3,
      },
    },
    required: ["tips"],
    additionalProperties: false,
  };

  const dataOut = await postJSON<OpenAIChatResponse>(OPENAI_CHAT_URL, {
    model: "gpt-4o-mini",
    response_format: {
      type: "json_schema",
      json_schema: { name: "WardrobeTips", schema: TipsSchema },
    },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.4,
  });

  const content =
    (dataOut.choices?.[0]?.message?.content as string | undefined) ?? "{}";

  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    parsed = extractFirstJSONObject(content);
  }

  const tipsRaw = Array.isArray((parsed as any)?.tips)
    ? ((parsed as any).tips as unknown[])
    : [];

  const tips = tipsRaw
    .filter((t) => typeof t === "string" && (t as string).trim())
    .slice(0, 3) as string[];

  while (tips.length < 3) {
    tips.push("Try a monochrome base and add one accent piece.");
  }

  return { tips };
}
