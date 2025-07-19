import Constants from 'expo-constants';
import OpenAI from 'openai';
import { Alert } from 'react-native';

function getOpenAIApiKey(): string | undefined {
  const extra = (Constants as any)?.extra;
  return extra?.OPENAI_API_KEY;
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
    console.error('OpenAI embedding error:', err);
    throw err;
  }
}
