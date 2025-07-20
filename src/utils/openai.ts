import Constants from 'expo-constants';
import OpenAI from 'openai';
import { Alert } from 'react-native';

function getOpenAIApiKey(): string | undefined {
  const c = Constants as any;
  return (
    c.expoConfig?.extra?.OPENAI_API_KEY ||
    c.manifest?.extra?.OPENAI_API_KEY ||
    c.extra?.OPENAI_API_KEY
  );
}

const openaiKey = getOpenAIApiKey();

if (!openaiKey) {
  throw new Error(
    '❌ Missing OPENAI_API_KEY. Make sure it’s defined under "extra" in app.config.js and restart with `expo start -c`.'
  );
}

export const openai = new OpenAI({
  apiKey: openaiKey,
});

export async function embedText(text: string): Promise<number[]> {
  try {
    const response = await openai.embeddings.create({
      model: 'text-embedding-ada-002',
      input: text,
    });

    return response.data[0].embedding;
  } catch (err: any) {
    if (err?.message?.includes('429')) {
      Alert.alert(
        'Outfit AI Unavailable',
        'OpenAI quota exceeded. Try again later.'
      );
      return [];
    }

    console.error('❌ OpenAI embedding error:', err);
    throw err;
  }
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dotProduct / (magnitudeA * magnitudeB);
}
