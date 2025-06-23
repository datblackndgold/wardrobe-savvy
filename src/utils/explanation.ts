// src/utils/explanation.ts

export function generateOutfitExplanation(
  outfit: { category: string; color: string }[],
  skinTone: string,
  bodyType: string,
  occasion?: string,
  weather?: string
): string {
  let explanation = `This outfit is suggested for a ${bodyType} body type and ${skinTone} skin tone.`;

  if (occasion) explanation += ` It's suitable for a ${occasion.toLowerCase()} occasion.`;
  if (weather) explanation += ` Works well in ${weather.toLowerCase()} weather.`;

  const categories = outfit.map(item => item.category).join(', ');
  const colors = outfit.map(item => item.color).join(', ');

  explanation += ` It includes items like ${categories}, with colors such as ${colors}.`;

  return explanation;
}
