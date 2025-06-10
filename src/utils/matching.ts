// src/utils/matching.ts

export type WardrobeItem = {
  id: string;
  category: string;
  color: string;
  imageUrl: string;
};

export function suggestOutfits(
  wardrobe: WardrobeItem[],
  skinTone: string,
  bodyType: string,
  occasion?: string,
  weather?: string
): WardrobeItem[][] {
  const suggestions: WardrobeItem[][] = [];

  const toneMap: Record<string, string[]> = {
    Fair: ['light blue', 'soft pink', 'lavender', 'gray'],
    Light: ['blue', 'green', 'lavender', 'camel'],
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

  const flatteringColors = toneMap[skinTone] || [];
  const bodyPrefs = bodyMap[bodyType] || [];
  const occasionPrefs = occasion ? occasionMap[occasion] || [] : [];
  const weatherPrefs = weather ? weatherMap[weather] || [] : [];

  wardrobe.forEach((item) => {
    const isColorMatch = flatteringColors.some(c =>
      item.color.toLowerCase().includes(c)
    );
    const isBodyMatch = bodyPrefs.some(c =>
      item.category.toLowerCase().includes(c)
    );
    const isOccasionMatch = occasionPrefs.some(c =>
      item.category.toLowerCase().includes(c)
    );
    const isWeatherMatch = weatherPrefs.some(c =>
      item.category.toLowerCase().includes(c)
    );

    if (isColorMatch || isBodyMatch || isOccasionMatch || isWeatherMatch) {
      const match: WardrobeItem[] = [item];
      const pair = wardrobe.find(
        (i) =>
          i !== item &&
          i.category !== item.category &&
          i.color !== item.color &&
          !match.includes(i)
      );
      if (pair) match.push(pair);
      suggestions.push(match);
    }
  });

  return suggestions.slice(0, 5);
}
