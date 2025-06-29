// src/utils/explanation.ts

export type OutfitItem = {
  category: string;
  color: string;
  score: number;        // combined rule+vector score 0–1
};

/**
 * Build a human‐readable explanation for why an outfit was selected.
 * Now includes each item’s AI confidence percentage.
 */
export function generateOutfitExplanation(
  outfit: OutfitItem[],
  skinTone: string,
  bodyType: string,
  occasion?: string,
  weather?: string
): string {
  // Core rationale
  let explanation = `Based on your ${bodyType.toLowerCase()} body type and ${skinTone.toLowerCase()} skin tone, `;
  if (occasion) {
    explanation += `this is ideal for a ${occasion.toLowerCase()} occasion`;
    if (weather) {
      explanation += ` in ${weather.toLowerCase()} weather`;
    }
    explanation += '.';
  } else if (weather) {
    explanation += `this will work well in ${weather.toLowerCase()} weather.`;
  } else {
    explanation += `here’s a balanced ensemble suggestion.`;
  }

  // List items + confidence
  const itemLines = outfit.map(item => {
    const pct = (item.score * 100).toFixed(0);
    return `\n• ${item.category} (${item.color}) — AI confidence: ${pct}%`;
  }).join('');

  explanation += ` It includes the following items, each selected by blending rule-based preferences and semantic similarity:${itemLines}`;

  return explanation;
}
