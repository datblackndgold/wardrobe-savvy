// src/utils/outfitHelper.ts

type WardrobeItem = {
  category: string;
  color: string;
  imageUrl: string;
};

type Profile = {
  skinTone: string;
  bodyType: string;
};

export function generateOutfitSuggestions(
  wardrobe: WardrobeItem[],
  profile: Profile
): WardrobeItem[][] {
  const combinations: WardrobeItem[][] = [];

  const tops = wardrobe.filter(item => item.category.toLowerCase().includes('shirt'));
  const bottoms = wardrobe.filter(item => item.category.toLowerCase().includes('pants') || item.category.toLowerCase().includes('shorts'));

  tops.forEach(top => {
    bottoms.forEach(bottom => {
      combinations.push([top, bottom]);
    });
  });

  return combinations.slice(0, 5); // Return 5 suggestions
}
