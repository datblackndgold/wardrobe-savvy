// src/utils/matching.ts

import { embedText, computeCosineSimilarity } from './openai.ts';

// ---------- Types ----------
export type WardrobeItem = {
  id: string;
  category: string;
  color: string;
  imageUrl: string;
  isFavorite?: boolean;
  confidence?: number;
  aiRawCategory?: string;
  aiRawColor?: string;
  [key: string]: any;
};

export type WardrobeItemWithScore = WardrobeItem & {
  score: number; // 0-1
};

// ----------- Outfit History (occasion added!) -------------
export type OutfitHistory = {
  outfitIds: string[]; // sorted
  date: string; // ISO
  liked?: boolean;
  occasion?: string;
}[];

// ----------- Constants ------------

// All categories you support grouped by usage
const CATEGORY_GROUPS = {
  tops: [
    't-shirt', 'shirt', 'blouse', 'sweater', 'hoodie', 'jacket', 'blazer', 'cardigan', 'tank top', 'long sleeve', 'polo shirt', 'crop top', 'tube top', 'dress shirt', 'jersey', 'camisole', 'pullover', 'jumper'
  ],
  bottoms: [
    'pants', 'jeans', 'shorts', 'skirt', 'slacks', 'leggings', 'joggers', 'capris', 'culottes', 'cargo shorts', 'mini skirt', 'maxi skirt', 'board shorts', 'cycling shorts'
  ],
  shoes: [
    'shoes', 'sneakers', 'loafers', 'sandals', 'boots', 'heels', 'flats', 'running shoes', 'trainers', 'athletic shoes', 'tennis shoes', 'basketball shoes', 'skate shoes', 'cleats', 'flip flops', 'slippers', 'moccasins', 'oxfords', 'derby shoes', 'monk strap', 'dress shoe', 'platforms', 'wedges', 'ballet flats', 'ankle boots', 'combat boots', 'chelsea boots', 'work boots', 'cowboy boots', 'hiking boots', 'chukka boots', 'rain boots', 'wellington boots'
  ],
  outerwear: [
    'jacket', 'blazer', 'coat', 'parka', 'windbreaker', 'denim jacket', 'leather jacket', 'bomber jacket', 'raincoat', 'trench coat', 'peacoat', 'overcoat', 'vest', 'shawl', 'poncho'
  ],
  dresses: [
    'dress', 'gown', 'romper', 'jumpsuit', 'suit'
  ],
};

// Colors that can clash badly
const CLASH_COLORS: [string, string][] = [
  ['Red', 'Green'],
  ['Orange', 'Pink'],
  ['Purple', 'Red'],
  ['Blue', 'Brown'],
  ['Green', 'Purple'],
  ['Yellow', 'Pink'],
];

// ---------- Helper Functions ----------

function areClashing(colorA: string, colorB: string) {
  return CLASH_COLORS.some(([a, b]) =>
    (colorA === a && colorB === b) || (colorA === b && colorB === a)
  );
}

// Returns "Winter", "Spring", "Summer", or "Fall"
function getSeason(date: Date = new Date()) {
  const month = date.getMonth();
  if ([11, 0, 1].includes(month)) return "Winter";
  if ([2, 3, 4].includes(month)) return "Spring";
  if ([5, 6, 7].includes(month)) return "Summer";
  return "Fall";
}

// Helper to normalize and sort outfit id array for unique check
function outfitKey(combo: WardrobeItem[]) {
  return combo.map(i => i.id).sort().join(',');
}

// Get category group (for bonus)
function getCategoryGroup(cat: string) {
  for (const group in CATEGORY_GROUPS) {
    if ((CATEGORY_GROUPS as any)[group].includes(cat)) return group;
  }
  return '';
}

function avg(arr: number[]) {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/**
 * Computes an averaged embedding vector representing the user's preferred "look" for an occasion.
 */
async function getPreferredOccasionVector(
  history: OutfitHistory,
  wardrobe: WardrobeItem[],
  targetOccasion?: string
): Promise<number[] | null> {
  if (!targetOccasion) return null;
  const relevant = history.filter(h => h.liked && h.occasion === targetOccasion);
  if (relevant.length === 0) return null;
  const vectors: number[][] = [];
  for (const h of relevant) {
    const items = h.outfitIds.map(id => wardrobe.find(w => w.id === id)).filter(Boolean);
    const desc = items.map(i => `${i!.category} ${i!.color}`).join(' ');
    try {
      const vec = await embedText(desc);
      if (Array.isArray(vec)) vectors.push(vec);
    } catch {}
  }
  if (vectors.length === 0) return null;
  const avgVector = vectors[0].map((_, i) =>
    vectors.reduce((sum, v) => sum + v[i], 0) / vectors.length
  );
  return avgVector;
}

// ---------- Main Matching Logic ----------

export async function suggestOutfits(
  wardrobe: WardrobeItem[],
  skinTone: string,
  bodyType: string,
  occasion?: string,
  weather?: string,
  history: OutfitHistory = [],
  skipDays: number = 7,
  season: string = getSeason(),
  dislikes: string[] = [],
  skipPatterns: string[] = ['plaid', 'stripe', 'animal print']
): Promise<WardrobeItemWithScore[][]> {
  const userText = `${skinTone} ${bodyType} ${occasion ?? ''} ${weather ?? ''} ${season}`.trim();
  let userVector: number[] = [];
  try {
    userVector = await embedText(userText);
  } catch (err) {
    userVector = new Array(512).fill(0);
  }

  // -------- Occasion memory vector --------
  let occasionVector: number[] | null = null;
  try {
    occasionVector = await getPreferredOccasionVector(history, wardrobe, occasion);
  } catch {
    occasionVector = null;
  }

  // Group wardrobe
  const getByGroup = (group: string) =>
    wardrobe.filter(item =>
      CATEGORY_GROUPS[group as keyof typeof CATEGORY_GROUPS]?.includes(item.category)
    );
  const tops = getByGroup('tops');
  const bottoms = getByGroup('bottoms');
  const shoes = getByGroup('shoes');
  const outerwear = getByGroup('outerwear');
  const dresses = getByGroup('dresses');
  const others = wardrobe.filter(
    item => !Object.values(CATEGORY_GROUPS).flat().includes(item.category)
  );

  // --------- Build Combos ---------
  const combos: WardrobeItem[][] = [];

  // Dress combos (dress + shoes + outerwear/other)
  for (const dress of dresses) {
    if (shoes.length) {
      for (const shoe of shoes) {
        if (shoe.id === dress.id) continue;
        for (const out of outerwear.length ? outerwear : [{} as WardrobeItem]) {
          if (out.id && [dress.id, shoe.id].includes(out.id)) continue;
          if (out.id) combos.push([dress, shoe, out]);
          else combos.push([dress, shoe]);
        }
      }
    } else {
      combos.push([dress]);
    }
  }

  // Standard combos: top, bottom, shoe, + outerwear or other (if available)
  for (const top of tops) {
    for (const bottom of bottoms) {
      if (top.id === bottom.id) continue;
      for (const shoe of shoes.length ? shoes : [{} as WardrobeItem]) {
        if (shoe.id && [top.id, bottom.id].includes(shoe.id)) continue;
        for (const out of outerwear.length ? outerwear : [{} as WardrobeItem]) {
          if (out.id && [top.id, bottom.id, shoe.id].includes(out.id)) continue;
          // Allow a max of 4 pieces
          const combo: WardrobeItem[] = [top, bottom];
          if (shoe.id) combo.push(shoe);
          if (out.id) combo.push(out);
          combos.push(combo);
        }
      }
    }
  }

  // Optionally add others as accessories, but don't make standalone outfits

  // --------- Filter: Not recently worn, not disliked, not incomplete ---------
  const today = new Date();
  const recentKeys = new Set(
    history
      .filter(
        h =>
          (new Date(today).getTime() - new Date(h.date).getTime()) / (1000 * 60 * 60 * 24) < skipDays
      )
      .map(h => h.outfitIds.join(','))
  );

  const scored: WardrobeItemWithScore[][] = await Promise.all(
    combos.map(async combo => {
      const idsKey = outfitKey(combo);

      // FILTERS: No repeats, dislikes, incomplete, or pattern clash
      if (
        recentKeys.has(idsKey) ||
        combo.some(i => dislikes.includes(i.id)) ||
        combo.some(i => !i.id || !i.category || !i.color || !i.imageUrl)
      ) return [];

      // Prevent two "statement" patterns in one outfit
      if (
        combo.filter(i =>
          skipPatterns.some(p =>
            (i.aiRawCategory || '').toLowerCase().includes(p)
          )
        ).length > 1
      ) return [];

      // No duplicate categories or colors
      const catSet = new Set(combo.map(i => i.category));
      const colorSet = new Set(combo.map(i => i.color));
      if (catSet.size < combo.length || colorSet.size < combo.length) return [];

      // Season/weather filter (simple: don't suggest shorts/skirts in winter)
      if (
        (season === 'Winter' || (weather && weather.toLowerCase().includes('cold'))) &&
        combo.some(i => ['shorts', 'skirt', 'mini skirt', 'board shorts', 'cycling shorts'].includes(i.category))
      ) return [];
      if (
        (season === 'Summer' || (weather && weather.toLowerCase().includes('hot'))) &&
        combo.some(i => ['jacket', 'coat', 'sweater', 'hoodie', 'parka', 'overcoat'].includes(i.category))
      ) return [];

      // Color harmony (clash penalty)
      let harmony = 1.0;
      const colorArr = combo.map(i => i.color);
      for (let i = 0; i < colorArr.length - 1; i++) {
        for (let j = i + 1; j < colorArr.length; j++) {
          if (areClashing(colorArr[i], colorArr[j])) harmony *= 0.65;
        }
      }

      // Prioritize combos with shoes
      let shoesBonus = combo.some(i => getCategoryGroup(i.category) === 'shoes') ? 1.1 : 1.0;
      // Prioritize outerwear in Fall/Winter
      let outerwearBonus = (season === "Fall" || season === "Winter") && combo.some(i => getCategoryGroup(i.category) === 'outerwear') ? 1.07 : 1.0;

      // AI confidence
      const minConf = Math.min(...combo.map(i => typeof i.confidence === "number" ? i.confidence : 0.5));
      if (minConf < 0.6) harmony *= 0.85;

      // Favorite boost
      const favoriteBonus = combo.some(i => i.isFavorite) ? 1.12 : 1.0;

      // User feedback: outfit was liked recently? (bonus)
      let feedbackBonus = 1.0;
      const matchHistory = history.find(h => h.outfitIds.join(',') === idsKey);
      if (matchHistory?.liked) feedbackBonus = 1.08;

      // --------- USER LEARNING: Vector similarity ---------
      let vecSim: number = 0;
      try {
        const outfitDesc = combo.map(i => `${i.category} ${i.color}`).join(' ');
        const outfitVector = await embedText(outfitDesc);

        let userSim = computeCosineSimilarity(userVector, outfitVector);

        // If user has a learned "look" for this occasion, blend that similarity in!
        let occasionSim = 0;
        if (occasionVector) {
          occasionSim = computeCosineSimilarity(occasionVector, outfitVector);
        }
        // Weighted: 70% standard match, 30% occasion-preferred look
        vecSim = occasionVector
          ? (userSim * 0.7 + occasionSim * 0.3)
          : userSim;
      } catch (e) {
        vecSim = 0;
      }

      // Final score: tune weights for your app!
      const score =
        (harmony * 0.19) +
        (vecSim * 0.37) +
        (favoriteBonus * 0.13) +
        (feedbackBonus * 0.13) +
        (minConf * 0.05) +
        (shoesBonus * 0.08) +
        (outerwearBonus * 0.05);

      return combo.map(item => ({
        ...item,
        score,
      }));
    })
  );

  // Remove empty and incomplete combos
  const validCombos = scored.filter(
    arr => arr.length > 0 && arr.every(i => i.id && i.category && i.color && i.imageUrl)
  );

  // Sort by avg score, highest first
  validCombos.sort((a, b) => avg(b.map(x => x.score)) - avg(a.map(x => x.score)));

  // Fallback: unique pairs only
  if (validCombos.length === 0) {
    const fallback: WardrobeItemWithScore[][] = [];
    for (let i = 0; i < wardrobe.length; i++) {
      for (let j = i + 1; j < wardrobe.length; j++) {
        const a = wardrobe[i];
        const b = wardrobe[j];
        if (
          a.category !== b.category &&
          a.id && b.id &&
          a.category && b.category &&
          a.color && b.color &&
          a.imageUrl && b.imageUrl
        ) {
          fallback.push([
            { ...a, score: 0.5 },
            { ...b, score: 0.5 },
          ]);
        }
      }
    }
    return fallback.slice(0, 3);
  }

  return validCombos.slice(0, 5);
}
