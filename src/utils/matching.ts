// src/utils/matching.ts

import computeCosineSimilarity from 'compute-cosine-similarity';
import { embedText } from './openai';

export type WardrobeItem = {
  id: string;
  category: string;
  color: string;
  imageUrl: string;
};

export type WardrobeItemWithScore = WardrobeItem & {
  /** Combined score: 0–1 */
  score: number;
};

function avg(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/**
 * Suggest outfits by combining rule-based preferences with
 * OpenAI embedding vector similarity.
 */
export async function suggestOutfits(
  wardrobe: WardrobeItem[],
  skinTone: string,
  bodyType: string,
  occasion?: string,
  weather?: string
): Promise<WardrobeItemWithScore[][]> {
  // 1️⃣ Embed user profile into a vector
  const userText = `${skinTone} ${bodyType} ${occasion ?? ''} ${weather ?? ''}`.trim();
  let userVector: number[] = [];
  try {
    userVector = await embedText(userText);
  } catch (err) {
    console.error('Failed to embed user profile:', err);
  }

  // 2️⃣ Rule-based preference maps
  const toneMap: Record<string, string[]> = {
    Fair: ['light blue', 'pastel pink', 'lavender', 'gray', 'white'],
    Light: ['sky blue', 'mint green', 'beige', 'camel'],
    Medium: ['red', 'teal', 'olive', 'mustard'],
    Olive: ['coral', 'maroon', 'navy', 'earth tones'],
    Tan: ['white', 'blue', 'charcoal', 'beige'],
    Brown: ['cream', 'purple', 'cobalt', 'burnt orange'],
    Dark: ['gold', 'red', 'emerald', 'yellow'],
    Deep: ['white', 'bright red', 'royal blue', 'silver'],
  };
  const bodyMap: Record<string, string[]> = {
    'Ectomorph (Lean)': ['jacket', 'layered'],
    'Mesomorph (Muscular)': ['t-shirt', 'slim'],
    'Endomorph (Curvy)': ['dress', 'high-waisted'],
    Athletic: ['crop', 'fitted'],
    Petite: ['short', 'cropped'],
    Tall: ['maxi', 'long'],
    'Plus Size': ['flowy', 'dark'],
    'Slim Thick': ['bodycon', 'fitted'],
    'Broad Shoulders': ['v-neck', 'a-line'],
    'Pear-Shaped': ['bright', 'neutral'],
    Hourglass: ['wrap', 'belted'],
    Rectangle: ['ruffled', 'layered'],
    'Inverted Triangle': ['a-line', 'bootcut'],
  };
  const occasionMap: Record<string, string[]> = {
    Casual: ['t-shirt', 'jeans', 'hoodie'],
    Formal: ['blazer', 'shirt', 'slacks', 'suit'],
    Business: ['blazer', 'button-up', 'skirt'],
    Athletic: ['tank', 'shorts', 'leggings'],
    Party: ['dress', 'heels', 'jacket'],
  };
  const weatherMap: Record<string, string[]> = {
    Warm: ['t-shirt', 'shorts'],
    Cold: ['jacket', 'sweater'],
    Rainy: ['raincoat', 'hoodie'],
    Hot: ['tank', 'shorts'],
    Cool: ['light sweater', 'jeans'],
  };

  const flatteringColors = toneMap[skinTone] ?? [];
  const bodyPrefs = bodyMap[bodyType] ?? [];
  const occasionPrefs = occasion ? (occasionMap[occasion] ?? []) : [];
  const weatherPrefs = weather ? (weatherMap[weather] ?? []) : [];

  // 3️⃣ Rule-based scoring (0–1)
  function baseScore(item: WardrobeItem): number {
    let s = 0;
    if (flatteringColors.some(c => item.color.toLowerCase().includes(c))) s++;
    if (bodyPrefs.some(c => item.category.toLowerCase().includes(c))) s++;
    if (occasionPrefs.some(c => item.category.toLowerCase().includes(c))) s++;
    if (weatherPrefs.some(c => item.category.toLowerCase().includes(c))) s++;
    return s / 4;
  }

  // 4️⃣ Build combinations and compute blended score
  const suggestions: WardrobeItemWithScore[][] = [];
  for (let i = 0; i < wardrobe.length; i++) {
    const first = wardrobe[i];
    const second = wardrobe.find(
      x => x.id !== first.id && x.category !== first.category && x.color !== first.color
    );
    const third = wardrobe.find(
      x =>
        x.id !== first.id &&
        x.id !== second?.id &&
        x.category !== first.category &&
        x.category !== second?.category &&
        x.color !== first.color &&
        x.color !== second?.color
    );
    const outfit = [first, second, third].filter(Boolean) as WardrobeItem[];
    if (outfit.length < 2) continue;

    const scored = await Promise.all(
      outfit.map(async item => {
        const bs = baseScore(item);

        // 🚧 Handle potential null from computeCosineSimilarity
        let vs = 0;
        try {
          const itemVector = await embedText(`${item.category} ${item.color}`);
          const rawVs = computeCosineSimilarity(userVector, itemVector);
          vs = rawVs ?? 0;
        } catch (err) {
          console.error(`Embedding or similarity error for ${item.id}:`, err);
        }

        const combined = bs * 0.7 + vs * 0.3;
        console.log(
          `Item ${item.id}: baseScore=${bs.toFixed(2)}, vectorSim=${vs.toFixed(2)}, combined=${combined.toFixed(2)}`
        );
        return { ...item, score: combined };
      })
    );

    suggestions.push(scored);
  }

  // 5️⃣ Sort by average score and return top 5
  return suggestions
    .sort((a, b) => avg(b.map(x => x.score)) - avg(a.map(x => x.score)))
    .slice(0, 5);
}
