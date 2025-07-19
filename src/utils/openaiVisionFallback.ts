// src/utils/openaiVisionFallback.ts
import OpenAI from 'openai';
import Constants from 'expo-constants';

let openai: OpenAI | null = null;

// Dynamically check and initialize only if key is present
const openaiKey =
  (Constants as any)?.expoConfig?.extra?.OPENAI_API_KEY ||
  (Constants as any)?.manifest?.extra?.OPENAI_API_KEY;

if (openaiKey) {
  openai = new OpenAI({ apiKey: openaiKey });
}

export async function askOpenAIVision(base64: string): Promise<string> {
  if (!openai) {
    console.warn('OpenAI API key not found — skipping fallback.');
    return 'unknown';
  }

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'What is the clothing category in this image? Respond with only one or two words, like "tshirt", "dress", "hoodie", etc.',
            },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${base64}` },
            },
          ],
        },
      ],
      max_tokens: 30,
    });

    return (
      response?.choices?.[0]?.message?.content?.toLowerCase()?.trim() || 'unknown'
    );
  } catch (error: any) {
    console.error('OpenAI fallback error:', error?.message || error);
    return 'unknown';
  }
}
