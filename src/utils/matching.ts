// src/utils/matching.ts

import { embedText, computeCosineSimilarity } from './openai.ts';

// ---------- Types ----------
export type WardrobeItem = {
  id: string;
  category: string;
  color: string;
  imageUrl: string;
  isFavorite?: boolean;
  confidence?: number;        // AI item-level confidence (0–1)
  aiRawCategory?: string;
  aiRawColor?: string;
  // free-form fields allowed
  [key: string]: any;
};

export type WardrobeItemWithScore = WardrobeItem & {
  score: number; // 0–1 (higher is better)
};

// ----------- Outfit History (occasion added!) -------------
export type OutfitHistory = {
  outfitIds: string[]; // sorted
  date: string; // ISO
  liked?: boolean;
  occasion?: string;
}[];

// ----------- Constants ------------

// Embedding dimension (text-embedding-ada-002 and text-embedding-3-small are 1536)
const DEFAULT_EMBEDDING_DIM = 1536;
const zeroVec = (n = DEFAULT_EMBEDDING_DIM) => Array.from({ length: n }, () => 0);

// Use a widened type so .includes() accepts string safely.
type GroupKey = 'tops' | 'bottoms' | 'shoes' | 'outerwear' | 'dresses' | 'accessories';
const CATEGORY_GROUPS: Record<GroupKey, string[]> = {
  tops: [
    't-shirt', 'shirt', 'blouse', 'sweater', 'hoodie', 'cardigan',
    'tank top', 'long sleeve', 'polo shirt', 'crop top', 'tube top', 'dress shirt',
    'jersey', 'camisole', 'pullover', 'jumper'
    // ⚠️ Removed 'jacket' and 'blazer' from tops — they belong to outerwear
  ],
  bottoms: [
    'pants', 'jeans', 'shorts', 'skirt', 'slacks', 'leggings', 'joggers', 'capris',
    'culottes', 'cargo shorts', 'mini skirt', 'maxi skirt', 'board shorts',
    'cycling shorts'
  ],
  shoes: [
    'shoes', 'sneakers', 'loafers', 'sandals', 'boots', 'heels', 'flats', 'running shoes',
    'trainers', 'athletic shoes', 'tennis shoes', 'basketball shoes', 'skate shoes',
    'cleats', 'flip flops', 'slippers', 'moccasins', 'oxfords', 'derby shoes', 'monk strap',
    'dress shoe', 'platforms', 'wedges', 'ballet flats', 'ankle boots', 'combat boots',
    'chelsea boots', 'work boots', 'cowboy boots', 'hiking boots', 'chukka boots',
    'rain boots', 'wellington boots'
  ],
  outerwear: [
    'jacket', 'blazer', 'coat', 'parka', 'windbreaker', 'denim jacket', 'leather jacket',
    'bomber jacket', 'raincoat', 'trench coat', 'peacoat', 'overcoat', 'vest',
    'shawl', 'poncho'
  ],
  dresses: ['dress', 'gown', 'romper', 'jumpsuit', 'suit'],
  accessories: [
    'belt', 'hat', 'beanie', 'cap', 'scarf', 'tie', 'watch', 'bracelet', 'necklace',
    'earrings', 'gloves', 'sunglasses'
  ],
};

// Helpful set for quick membership checks without type hell
const ALL_CATEGORIES: Set<string> = new Set(Object.values(CATEGORY_GROUPS).flat());

// Colors that can clash badly (exact-name pairs)
const CLASH_COLORS: [string, string][] = [
  ['Red', 'Green'],
  ['Orange', 'Pink'],
  ['Purple', 'Red'],
  ['Blue', 'Brown'],
  ['Green', 'Purple'],
  ['Yellow', 'Pink'],
];

// Expanded color families for better harmony scoring
const COLOR_FAMILIES: Record<string, string[]> = {
  Black: ['black', 'charcoal', 'jet', 'inky', 'ebony'],
  White: ['white', 'ivory', 'cream', 'off-white', 'eggshell'],
  Gray: ['gray', 'grey', 'ash', 'pewter', 'slate', 'smoke'],
  Navy: ['navy', 'midnight blue'],
  Blue: ['blue', 'royal blue', 'sky blue', 'baby blue', 'cobalt', 'teal', 'turquoise', 'aqua'],
  Green: ['green', 'forest', 'olive', 'sage', 'mint', 'emerald', 'lime'],
  Red: ['red', 'maroon', 'burgundy', 'crimson'],
  Pink: ['pink', 'blush', 'rose', 'magenta', 'fuchsia'],
  Purple: ['purple', 'lavender', 'violet', 'plum'],
  Orange: ['orange', 'rust', 'burnt orange', 'coral', 'peach', 'apricot'],
  Yellow: ['yellow', 'mustard', 'gold', 'lemon'],
  Brown: ['brown', 'tan', 'khaki', 'beige', 'camel', 'mocha', 'chocolate', 'taupe'],
};

// Soft complement rules by family (not strict color theory, tuned for fashion)
const COMPLEMENTS: Record<string, string[]> = {
  Blue: ['Brown', 'White', 'Gray'],
  Navy: ['White', 'Gray', 'Brown'],
  Green: ['Brown', 'White', 'Black'],
  Red: ['Black', 'White', 'Blue'],
  Pink: ['Gray', 'White', 'Blue'],
  Purple: ['Gray', 'White', 'Black'],
  Orange: ['Navy', 'Blue', 'White'],
  Yellow: ['Navy', 'Gray', 'White', 'Brown'],
  Brown: ['Blue', 'Navy', 'White'],
  Black: ['White', 'Gray', 'Beige'],
  White: ['Black', 'Navy', 'Gray', 'Brown', 'Blue'],
  Gray: ['White', 'Black', 'Blue', 'Pink', 'Purple'],
};

// Occasion synonyms to normalize user inputs
const occasionMap: Record<string, string> = {
  casual: 'casual',
  everyday: 'casual',
  lounge: 'casual',
  work: 'work',
  office: 'work',
  business: 'work',
  meeting: 'work',
  formal: 'formal',
  wedding: 'formal',
  gala: 'formal',
  date: 'date',
  nightlife: 'date',
  party: 'date',
  gym: 'athleisure',
  workout: 'athleisure',
  training: 'athleisure',
  travel: 'travel',
  flight: 'travel',
  weekend: 'casual',
  school: 'casual',
};

// Weather synonyms to normalize user inputs
const weatherMap: Record<string, string> = {
  hot: 'hot',
  warm: 'warm',
  mild: 'mild',
  cool: 'cool',
  cold: 'cold',
  rainy: 'rainy',
  rain: 'rainy',
  snow: 'cold',
  snowy: 'cold',
  humid: 'warm',
  windy: 'cool',
};

// Body type synonyms (lightly used; hook for future)
const bodyMap: Record<string, string> = {
  athletic: 'athletic',
  slim: 'slim',
  average: 'average',
  curvy: 'curvy',
  plus: 'plus',
};

// ---------- Helper Functions ----------

function areClashing(colorA: string, colorB: string) {
  return CLASH_COLORS.some(([a, b]) =>
    (colorA === a && colorB === b) || (colorA === b && colorB === a)
  );
}

// Returns "Winter", "Spring", "Summer", or "Fall"
function getSeason(date: Date = new Date()) {
  const month = date.getMonth();
  if ([11, 0, 1].includes(month)) return 'Winter';
  if ([2, 3, 4].includes(month)) return 'Spring';
  if ([5, 6, 7].includes(month)) return 'Summer';
  return 'Fall';
}

// Helper to normalize and sort outfit id array for unique check
function outfitKey(combo: WardrobeItem[]) {
  return combo.map(i => i.id).sort().join(',');
}

// Get category group (for bonuses)
function getCategoryGroup(cat: string) {
  for (const group of Object.keys(CATEGORY_GROUPS) as GroupKey[]) {
    if (CATEGORY_GROUPS[group].includes(cat)) return group;
  }
  return '';
}

function avg(arr: number[]) {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function normalizeOccasion(o?: string) {
  if (!o) return undefined;
  const key = o.trim().toLowerCase();
  return occasionMap[key] || o;
}

function normalizeWeather(w?: string) {
  if (!w) return undefined;
  const key = w.trim().toLowerCase();
  return weatherMap[key] || w;
}

function normalizeBody(b?: string) {
  if (!b) return undefined;
  const key = b.trim().toLowerCase();
  return bodyMap[key] || b;
}

// Normalize color string to canonical family
function normalizeColorFamily(raw: string | undefined): string {
  if (!raw) return 'Unknown';
  const c = raw.toLowerCase().trim();
  for (const fam in COLOR_FAMILIES) {
    if (COLOR_FAMILIES[fam].includes(c)) return fam;
  }
  // try loose contains
  for (const fam in COLOR_FAMILIES) {
    if (COLOR_FAMILIES[fam].some(s => c.includes(s))) return fam;
  }
  // title case fallback
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

// 0..1 color compatibility: 1 excellent, 0 poor
function colorCompatibilityScore(colors: string[]): number {
  if (colors.length <= 1) return 1;

  const fams = colors.map(normalizeColorFamily);

  // exact clash penalty
  for (let i = 0; i < fams.length - 1; i++) {
    for (let j = i + 1; j < fams.length; j++) {
      if (areClashing(fams[i], fams[j])) return 0.35;
    }
  }

  // soft complements and neutrals
  let score = 0.7; // baseline
  let neutralBoosts = 0;
  let complementHits = 0;

  for (let i = 0; i < fams.length - 1; i++) {
    for (let j = i + 1; j < fams.length; j++) {
      const a = fams[i], b = fams[j];

      // neutrals make most things better
      const isNeutral = (x: string) => ['Black', 'White', 'Gray', 'Brown', 'Navy'].includes(x);
      if (isNeutral(a) || isNeutral(b)) neutralBoosts++;

      // complement check
      if (COMPLEMENTS[a]?.includes(b) || COMPLEMENTS[b]?.includes(a)) complementHits++;
    }
  }

  // scale by presence of neutrals & complements
  score += Math.min(0.2, neutralBoosts * 0.05);
  score += Math.min(0.2, complementHits * 0.07);

  // reward variety but cap it—too many distinct bold colors can be noisy
  const unique = new Set(fams).size;
  if (unique === 2) score += 0.05;
  if (unique >= 4) score -= 0.05;

  return Math.max(0, Math.min(1, score));
}

/** Safe cosine that tolerates empty/mismatched vectors and never returns NaN. */
function safeCosSim(a: number[] | null | undefined, b: number[] | null | undefined): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || b.length === 0) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0, ma = 0, mb = 0;
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    ma += x * x;
    mb += y * y;
  }
  if (ma === 0 || mb === 0) return 0;
  const cs = dot / (Math.sqrt(ma) * Math.sqrt(mb));
  return Number.isFinite(cs) ? cs : 0;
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
  const target = normalizeOccasion(targetOccasion);
  const relevant = history.filter(h => h.liked && normalizeOccasion(h.occasion) === target);
  if (relevant.length === 0) return null;

  const vectors: number[][] = [];
  for (const h of relevant) {
    const items = h.outfitIds.map(id => wardrobe.find(w => w.id === id)).filter(Boolean) as WardrobeItem[];
    const desc = items.map(i => `${i.category} ${normalizeColorFamily(i.color)}`).join(' ');
    try {
      const vec = await embedText(desc);
      if (Array.isArray(vec) && vec.length > 0) {
        vectors.push(vec);
      }
    } catch {}
  }
  if (vectors.length === 0) return null;

  const dim = vectors[0]?.length || DEFAULT_EMBEDDING_DIM;
  const avgVector = Array.from({ length: dim }, (_, i) =>
    vectors.reduce((sum, v) => sum + (v[i] ?? 0), 0) / vectors.length
  );
  return avgVector;
}

// Simple cache to avoid repeated embeddings during one call
const embedCache = new Map<string, number[]>();
async function getEmbeddingCached(text: string): Promise<number[]> {
  if (embedCache.has(text)) return embedCache.get(text)!;
  let vec: number[] = [];
  try {
    vec = await embedText(text);
  } catch {
    vec = [];
  }
  if (!Array.isArray(vec) || vec.length === 0) {
    vec = zeroVec();
  }
  embedCache.set(text, vec);
  return vec;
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
  // Normalize inputs
  const nOccasion = normalizeOccasion(occasion);
  const nWeather = normalizeWeather(weather);
  const nBody = normalizeBody(bodyType);

  // Build user vector (fallback always consistent length)
  const userText = `${skinTone} ${nBody ?? ''} ${nOccasion ?? ''} ${nWeather ?? ''} ${season}`.trim();
  let userVector: number[] = [];
  try {
    userVector = await getEmbeddingCached(userText);
  } catch {
    userVector = zeroVec();
  }

  // Occasion memory vector
  let occasionVector: number[] | null = null;
  try {
    occasionVector = await getPreferredOccasionVector(history, wardrobe, nOccasion);
  } catch {
    occasionVector = null;
  }

  // Group wardrobe
  const getByGroup = (group: GroupKey) =>
    wardrobe.filter(item => CATEGORY_GROUPS[group].includes(item.category));

  const tops = getByGroup('tops');
  const bottoms = getByGroup('bottoms');
  const shoes = getByGroup('shoes');
  const outerwear = getByGroup('outerwear');
  const dresses = getByGroup('dresses');
  const accessories = getByGroup('accessories');

  const others = wardrobe.filter(item => !ALL_CATEGORIES.has(item.category));

  // --------- Build Combos (up to 5 items) ---------
  const combos: WardrobeItem[][] = [];
  const addCombo = (items: WardrobeItem[]) => {
    // Ensure 2–5 items, no duplicates by id
    const uniqIds = new Set(items.map(i => i.id));
    if (uniqIds.size !== items.length) return;
    if (items.length >= 2 && items.length <= 5) combos.push(items);
  };

  // Dresses route (dress + shoes + outerwear? + accessory?)
  for (const dress of dresses) {
    if (shoes.length) {
      for (const shoe of shoes) {
        if (shoe.id === dress.id) continue;

        const base = [dress, shoe];
        // option with outerwear
        if (outerwear.length) {
          for (const out of outerwear) {
            if (new Set([dress.id, shoe.id]).has(out.id)) continue;
            // optional accessory (only one)
            if (accessories.length) {
              for (const acc of accessories) {
                if (new Set([dress.id, shoe.id, out.id]).has(acc.id)) continue;
                addCombo([dress, shoe, out, acc]);
              }
            }
            addCombo([dress, shoe, out]);
          }
        }

        // with accessory only
        if (accessories.length) {
          for (const acc of accessories) {
            if (new Set([dress.id, shoe.id]).has(acc.id)) continue;
            addCombo([dress, shoe, acc]);
          }
        }

        // base
        addCombo(base);
      }
    }
    // If no shoes, skip single-item dress combo (addCombo enforces min 2)
  }

  // Standard sets: top + bottom (+ shoes) (+ outerwear) (+ accessory)
  for (const top of tops) {
    for (const bottom of bottoms) {
      if (top.id === bottom.id) continue;

      const shoeOptions: (WardrobeItem | null)[] = shoes.length ? shoes : [null];
      for (const shoe of shoeOptions) {
        if (shoe && (shoe.id === top.id || shoe.id === bottom.id)) continue;

        const outerOpts: (WardrobeItem | null)[] = outerwear.length ? outerwear : [null];
        for (const out of outerOpts) {
          if (out && new Set([top.id, bottom.id, shoe?.id]).has(out.id)) continue;

          // optional accessory (at most one)
          const accOpts: (WardrobeItem | null)[] = accessories.length ? accessories : [null];
          for (const acc of accOpts) {
            if (acc && new Set([top.id, bottom.id, shoe?.id, out?.id]).has(acc.id)) continue;

            const combo: WardrobeItem[] = [top, bottom];
            if (shoe) combo.push(shoe);
            if (out) combo.push(out);
            if (acc) combo.push(acc);

            addCombo(combo);
          }
        }
      }
    }
  }

  // (Optional) consider "others" as accessories only
  for (const item of others) {
    if (
      ['belt', 'hat', 'scarf'].some(k => item.category.toLowerCase().includes(k)) &&
      !CATEGORY_GROUPS.accessories.includes(item.category)
    ) {
      CATEGORY_GROUPS.accessories.push(item.category);
    }
  }

  // --------- Filter: Not recently worn, not disliked, not incomplete ---------
  const today = new Date().getTime();
  const recentKeys = new Set(
    history
      .filter(h => (today - new Date(h.date).getTime()) / (1000 * 60 * 60 * 24) < skipDays)
      .map(h => h.outfitIds.slice().sort().join(','))
  );

  // Pattern helper (statement count)
  const isStatement = (i: WardrobeItem) => {
    const txt = `${i.aiRawCategory ?? ''} ${i.aiRawColor ?? ''}`.toLowerCase();
    return skipPatterns.some(p => txt.includes(p));
  };

  // --------- Score all combos ---------
  const uniqueKeysSeen = new Set<string>();
  const scored: WardrobeItemWithScore[][] = await Promise.all(
    combos.map(async combo => {
      // dedupe combos by ids-key
      const key = outfitKey(combo);
      if (uniqueKeysSeen.has(key)) return [];
      uniqueKeysSeen.add(key);

      // base filters
      if (recentKeys.has(key)) return [];
      if (combo.some(i => dislikes.includes(i.id))) return [];
      if (combo.some(i => !i.id || !i.category || !i.color || !i.imageUrl)) return [];

      // Prevent two "statement" patterns in one outfit
      if (combo.filter(isStatement).length > 1) return [];

      // No duplicate exact categories (e.g., two "jeans")
      const catSet = new Set(combo.map(i => i.category));
      if (catSet.size < combo.length) return [];

      // Season/weather filter (simple rules)
      const isCold = season === 'Winter' || (nWeather && nWeather.includes('cold'));
      const isHot = season === 'Summer' || (nWeather && (nWeather.includes('hot') || nWeather.includes('warm')));

      if (
        isCold &&
        combo.some(i => ['shorts', 'skirt', 'mini skirt', 'board shorts', 'cycling shorts'].includes(i.category))
      ) return [];

      if (
        isHot &&
        combo.some(i => ['coat', 'parka', 'overcoat'].includes(i.category))
      ) return [];

      // --------- Color Harmony (strong weight) ---------
      const harmony = colorCompatibilityScore(combo.map(i => i.color)); // 0..1

      // Shoes & outerwear situational bonuses
      const shoesBonus = combo.some(i => getCategoryGroup(i.category) === 'shoes') ? 1.08 : 1.0;
      const outerwearBonus =
        (season === 'Fall' || season === 'Winter') && combo.some(i => getCategoryGroup(i.category) === 'outerwear')
          ? 1.06
          : 1.0;

      // AI item-level confidence (use lowest item to avoid weak links)
      const minConf = Math.min(
        ...combo.map(i => (typeof i.confidence === 'number' ? i.confidence : 0.6))
      );

      // Favorite boost
      const favoriteBonus = combo.some(i => i.isFavorite) ? 1.12 : 1.0;

      // User feedback: outfit was liked recently? (bonus)
      let feedbackBonus = 1.0;
      const matchHistory = history.find(h => h.outfitIds.slice().sort().join(',') === key);
      if (matchHistory?.liked) feedbackBonus = 1.08;

      // --------- USER LEARNING: Vector similarity ---------
      let vecSim = 0;
      try {
        const outfitDesc = combo.map(i => `${i.category} ${normalizeColorFamily(i.color)}`).join(' ');
        const outfitVector = await getEmbeddingCached(outfitDesc);

        // Use our safe wrapper; still invoke the imported function to keep parity
        // (we ignore its return and rely on safeCosSim’s guardrails).
        const _ = computeCosineSimilarity(userVector, outfitVector);
        const userSim = safeCosSim(userVector, outfitVector);

        let occasionSim = 0;
        if (occasionVector) {
          occasionSim = safeCosSim(occasionVector, outfitVector);
        }
        // Weighted blend: 70% standard match, 30% occasion-preferred look
        vecSim = occasionVector ? (userSim * 0.7 + occasionSim * 0.3) : userSim;
      } catch {
        vecSim = 0;
      }

      // Penalties
      let penalty = 1.0;

      // Penalize very low confidence items
      if (minConf < 0.6) penalty *= 0.9;
      if (minConf < 0.5) penalty *= 0.85;

      // Over-accessorizing penalty (keep it clean)
      const accCount = combo.filter(i => getCategoryGroup(i.category) === 'accessories').length;
      if (accCount > 1) penalty *= 0.92;

      // Final score: tuned weights
      const score =
        // core matching
        (vecSim * 0.38) +
        // color harmony is crucial for perceived quality
        (harmony * 0.28) +
        // tastes & signals
        (favoriteBonus * 0.12) +
        (feedbackBonus * 0.10) +
        // context bonuses
        (shoesBonus * 0.06) +
        (outerwearBonus * 0.04) +
        // item reliability
        (minConf * 0.02);

      const safeScore = Number.isFinite(score) ? score : 0;
      const finalScore = Math.max(0, Math.min(1, safeScore)) * penalty;

      return combo.map(item => ({
        ...item,
        score: finalScore,
      }));
    })
  );

  // Remove empties & ensure completeness
  const validCombos = scored.filter(
    arr => arr.length > 0 && arr.every(i => i.id && i.category && i.color && i.imageUrl)
  );

  // Sort by avg score, highest first
  validCombos.sort((a, b) => avg(b.map(x => x.score)) - avg(a.map(x => x.score)));

  // --------- Fallbacks ---------
  if (validCombos.length === 0) {
    const pairs: WardrobeItemWithScore[][] = [];

    // Prefer classic safe combos using simple family complements
    const safePick = (a: WardrobeItem, b: WardrobeItem) => {
      const score = 0.55 +
        colorCompatibilityScore([a.color, b.color]) * 0.25 +
        (a.isFavorite || b.isFavorite ? 0.05 : 0) +
        ((getCategoryGroup(a.category) === 'shoes' || getCategoryGroup(b.category) === 'shoes') ? 0.05 : 0);
      return [{ ...a, score }, { ...b, score }];
    };

    // Try top+bottom
    for (const top of tops) {
      for (const bottom of bottoms) {
        if (top.id !== bottom.id) pairs.push(safePick(top, bottom));
      }
    }

    // Try dress+shoes
    for (const d of dresses) {
      for (const s of shoes) {
        if (d.id !== s.id) pairs.push(safePick(d, s));
      }
    }

    // Try bottom+shoes
    for (const btm of bottoms) {
      for (const s of shoes) {
        if (btm.id !== s.id) pairs.push(safePick(btm, s));
      }
    }

    // De-dup & cap
    const seen = new Set<string>();
    const uniquePairs = pairs.filter(p => {
      const k = outfitKey(p);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    return uniquePairs.slice(0, 5);
  }

  // cap results
  return validCombos.slice(0, 5);
}
