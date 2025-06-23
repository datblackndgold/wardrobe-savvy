export type WardrobeItem = {
  id: string;
  category: string;
  color: string;
  imageUrl: string;
};

export type WardrobeItemWithConfidence = WardrobeItem & {
  confidence: number;
};

export function suggestOutfits(
  wardrobe: WardrobeItem[],
  skinTone: string,
  bodyType: string,
  occasion?: string,
  weather?: string
): WardrobeItemWithConfidence[][] {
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
    'Ectomorph (Lean)': ['jacket', 'layered', 'slim'],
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
    Casual: ['t-shirt', 'jeans', 'hoodie', 'cropped'],
    Formal: ['blazer', 'shirt', 'slacks', 'suit', 'dress'],
    Business: ['blazer', 'button-up', 'skirt', 'heels'],
    Athletic: ['tank', 'shorts', 'leggings', 'sportswear'],
    Party: ['dress', 'heels', 'jacket', 'glitter'],
  };

  const weatherMap: Record<string, string[]> = {
    Warm: ['t-shirt', 'shorts', 'tank'],
    Cold: ['jacket', 'sweater', 'hoodie'],
    Rainy: ['raincoat', 'hoodie', 'boots'],
    Hot: ['tank', 'shorts'],
    Cool: ['light sweater', 'jeans', 'hoodie'],
  };

  const flatteringColors = toneMap[skinTone] || [];
  const bodyPrefs = bodyMap[bodyType] || [];
  const occasionPrefs = occasion ? occasionMap[occasion] || [] : [];
  const weatherPrefs = weather ? weatherMap[weather] || [] : [];

  console.log(`→ Flattering Colors for ${skinTone}`, flatteringColors);
  console.log(`→ Body Prefs for ${bodyType}`, bodyPrefs);
  console.log(`→ Occasion Prefs:`, occasionPrefs);
  console.log(`→ Weather Prefs:`, weatherPrefs);

  function normalize(value: string): string {
    return value.trim().toLowerCase();
  }

  function scoreItem(item: WardrobeItem): number {
    const color = normalize(item.color);
    const category = normalize(item.category);

    const colorMatch = flatteringColors.some(c => color.includes(normalize(c)));
    const bodyMatch = bodyPrefs.some(c => category.includes(normalize(c)));
    const occasionMatch = occasionPrefs.some(c => category.includes(normalize(c)));
    const weatherMatch = weatherPrefs.some(c => category.includes(normalize(c)));

    const matches = [colorMatch, bodyMatch, occasionMatch, weatherMatch];
    const score = matches.filter(Boolean).length / 4;

    console.log(`Scoring item: ${category}, ${color}`);
    console.log(`→ Matches: color=${colorMatch}, body=${bodyMatch}, occasion=${occasionMatch}, weather=${weatherMatch}`);
    console.log(`→ Confidence Score: ${score}`);

    return score;
  }

  const suggestions: WardrobeItemWithConfidence[][] = [];

  // Brute force loop for all 3-item combinations (can extend to 4 or 5 if needed)
  for (let i = 0; i < wardrobe.length; i++) {
    for (let j = i + 1; j < wardrobe.length; j++) {
      for (let k = j + 1; k < wardrobe.length; k++) {
        const items = [wardrobe[i], wardrobe[j], wardrobe[k]];

        // Must have distinct categories and colors
        const categories = new Set(items.map(i => normalize(i.category)));
        const colors = new Set(items.map(i => normalize(i.color)));
        if (categories.size < items.length || colors.size < items.length) continue;

        const withConfidence = items.map(item => ({
          ...item,
          confidence: scoreItem(item),
        }));

        const avgConfidence =
          withConfidence.reduce((sum, item) => sum + item.confidence, 0) /
          withConfidence.length;

        console.log(`Outfit avg confidence: ${avgConfidence}`);
        suggestions.push(withConfidence);
      }
    }
  }

  const highConfidence = suggestions
    .filter(group => {
      const avg =
        group.reduce((sum, item) => sum + item.confidence, 0) / group.length;
      return avg >= 0.5;
    })
    .sort((a, b) => {
      const aAvg = a.reduce((acc, cur) => acc + cur.confidence, 0) / a.length;
      const bAvg = b.reduce((acc, cur) => acc + cur.confidence, 0) / b.length;
      return bAvg - aAvg;
    });

  if (highConfidence.length > 0) {
    return highConfidence.slice(0, 5);
  }

  // Fallback: return top 3 by confidence even if below 0.5 threshold
  console.warn('⚠️ No high-confidence outfits found. Returning fallback options...');
  return suggestions
    .sort((a, b) => {
      const aAvg = a.reduce((acc, cur) => acc + cur.confidence, 0) / a.length;
      const bAvg = b.reduce((acc, cur) => acc + cur.confidence, 0) / b.length;
      return bAvg - aAvg;
    })
    .slice(0, 3);
}
