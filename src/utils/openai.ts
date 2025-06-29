// src/utils/openai.ts
import OpenAI from "openai";

// Instantiate the client. Make sure your OPENAI_API_KEY is available at runtime,
// e.g. via process.env.OPENAI_API_KEY or Expo Constants + expo-constants / react-native-dotenv.
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY!,
});

/**
 * Embed a single string into a vector using the text-embedding-ada-002 model.
 */
export async function embedText(text: string): Promise<number[]> {
  const response = await openai.embeddings.create({
    model: "text-embedding-ada-002",
    input: text,
  });

  // v4 returns an object with data: Array<{ embedding: number[] }>
  if (!response.data || response.data.length === 0) {
    throw new Error("No embedding returned from OpenAI");
  }
  return response.data[0].embedding;
}
