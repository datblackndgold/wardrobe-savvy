// src/utils/matching.ts
/**
 * Wardrobe Savvy — Matching Engine (v2.1)
 * ---------------------------------------
 * - Keeps your existing types, exports, and OpenAI embedding integration.
 * - Safer scoring (no NaN), better color logic, and stricter combo building.
 * - Learns user taste from history by occasion vector (if likes are recorded).
 * - Weather is OPTIONAL and applied as a *soft* preference (no hard bans).
 *
 * Output: Array of outfit combos (2–5 items) where each item is augmented with a unified `score` (0–1).
 */

import { embedText, computeCosineSimilarity } from "./openai.ts";

// ---------- Types ----------
export type WardrobeItem = {
  id: string;
  category: string;
  color: string;
  imageUrl: string;
  isFavorite?: boolean;
  confidence?: number; // AI item-level confidence (0–1)
  aiRawCategory?: string;
  aiRawColor?: string;
  tags?: string[]; // optional tags like "structured", "high-rise", etc.
  weight?: "light" | "mid" | "heavy";
  waterproof?: boolean;
  insulated?: boolean;
  breathability?: "low" | "mid" | "high";
  formality?: "casual" | "smart-casual" | "business" | "formal";
  pattern?: "solid" | "striped" | "check" | "graphic" | "print" | "textured";
  fit?: "slim" | "regular" | "relaxed";
  vector?: number[]; // optional precomputed vector
  [key: string]: any; // free-form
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
type GroupKey =
  | "tops"
  | "bottoms"
  | "shoes"
  | "outerwear"
  | "dresses"
  | "accessories";

const CATEGORY_GROUPS: Record<GroupKey, string[]> = {
  tops: [
    "t-shirt",
    "shirt",
    "blouse",
    "sweater",
    "hoodie",
    "cardigan",
    "tank top",
    "long sleeve",
    "polo shirt",
    "crop top",
    "tube top",
    "dress shirt",
    "jersey",
    "camisole",
    "pullover",
    "jumper",
  ],
  bottoms: [
    "pants",
    "jeans",
    "shorts",
    "skirt",
    "slacks",
    "leggings",
    "joggers",
    "capris",
    "culottes",
    "cargo shorts",
    "mini skirt",
    "maxi skirt",
    "board shorts",
    "cycling shorts",
    "chinos",
    "trousers",
  ],
  shoes: [
    "shoes",
    "sneakers",
    "loafers",
    "sandals",
    "boots",
    "heels",
    "flats",
    "running shoes",
    "trainers",
    "athletic shoes",
    "tennis shoes",
    "basketball shoes",
    "skate shoes",
    "cleats",
    "flip flops",
    "slippers",
    "moccasins",
    "oxfords",
    "derby shoes",
    "monk strap",
    "dress shoe",
    "platforms",
    "wedges",
    "ballet flats",
    "ankle boots",
    "combat boots",
    "chelsea boots",
    "work boots",
    "cowboy boots",
    "hiking boots",
    "chukka boots",
    "rain boots",
    "wellington boots",
  ],
  outerwear: [
    "jacket",
    "blazer",
    "coat",
    "parka",
    "windbreaker",
    "denim jacket",
    "leather jacket",
    "bomber jacket",
    "raincoat",
    "trench coat",
    "peacoat",
    "overcoat",
    "vest",
    "shawl",
    "poncho",
    "puffer",
  ],
  dresses: ["dress", "gown", "romper", "jumpsuit"],
  accessories: [
    "belt",
    "hat",
    "beanie",
    "cap",
    "scarf",
    "tie",
    "watch",
    "bracelet",
    "necklace",
    "earrings",
    "gloves",
    "sunglasses",
    "bag",
  ],
};

const ALL_CATEGORIES: Set<string> = new Set(Object.values(CATEGORY_GROUPS).flat());

// Colors that can clash badly (exact-name pairs)
const CLASH_COLORS: [string, string][] = [
  ["Red", "Green"],
  ["Orange", "Pink"],
  ["Purple", "Red"],
  ["Blue", "Brown"],
  ["Green", "Purple"],
  ["Yellow", "Pink"],
];

// Expanded color families for better harmony scoring
const COLOR_FAMILIES: Record<string, string[]> = {
  Black: ["black", "charcoal", "jet", "inky", "ebony"],
  White: ["white", "ivory", "cream", "off-white", "eggshell"],
  Gray: ["gray", "grey", "ash", "pewter", "slate", "smoke"],
  Navy: ["navy", "midnight blue"],
  Blue: ["blue", "royal blue", "sky blue", "baby blue", "cobalt", "teal", "turquoise", "aqua"],
  Green: ["green", "forest", "olive", "sage", "mint", "emerald", "lime"],
  Red: ["red", "maroon", "burgundy", "crimson"],
  Pink: ["pink", "blush", "rose", "magenta", "fuchsia"],
  Purple: ["purple", "lavender", "violet", "plum"],
  Orange: ["orange", "rust", "burnt orange", "coral", "peach", "apricot"],
  Yellow: ["yellow", "mustard", "gold", "lemon"],
  Brown: ["brown", "tan", "khaki", "beige", "camel", "mocha", "chocolate", "taupe"],
};

// Soft complement rules by family (not strict color theory, tuned for fashion)
const COMPLEMENTS: Record<string, string[]> = {
  Blue: ["Brown", "White", "Gray"],
  Navy: ["White", "Gray", "Brown"],
  Green: ["Brown", "White", "Black"],
  Red: ["Black", "White", "Blue"],
  Pink: ["Gray", "White", "Blue"],
  Purple: ["Gray", "White", "Black"],
  Orange: ["Navy", "Blue", "White"],
  Yellow: ["Navy", "Gray", "White", "Brown"],
  Brown: ["Blue", "Navy", "White"],
  Black: ["White", "Gray", "Beige"],
  White: ["Black", "Navy", "Gray", "Brown", "Blue"],
  Gray: ["White", "Black", "Blue", "Pink", "Purple"],
};

// Occasion synonyms to normalize user inputs
const occasionMap: Record<string, string> = {
  casual: "casual",
  everyday: "casual",
  lounge: "casual",
  errands: "casual",
  brunch: "casual",
  coffee: "casual",
  weekend: "casual",
  school: "casual",

  work: "work",
  office: "work",
  business: "work",
  meeting: "work",
  interview: "work",

  formal: "formal",
  wedding: "formal",
  gala: "formal",
  cocktail: "formal",

  date: "date",
  nightlife: "date",
  "night out": "date",
  club: "date",
  bar: "date",
  party: "date",

  gym: "athleisure",
  workout: "athleisure",
  training: "athleisure",

  travel: "travel",
  flight: "travel",
  airport: "travel",
};

// Weather synonyms to normalize user inputs
// NOTE: We map OpenWeather "main" values into soft buckets ("mild", "rainy", etc.)
// so weather stays a *nudge*, not a hard rule.
const weatherMap: Record<string, string> = {
  hot: "hot",
  warm: "warm",
  mild: "mild",
  cool: "cool",
  cold: "cold",

  rainy: "rainy",
  rain: "rainy",
  storm: "rainy",
  storms: "rainy",
  thunderstorm: "rainy",
  drizzle: "rainy",
  mist: "rainy",
  fog: "rainy",

  snow: "cold",
  snowy: "cold",
  hail: "cold",

  humid: "warm",
  windy: "cool",
  wind: "cool",

  clear: "mild",
  sunny: "warm",
  sun: "warm",
  clouds: "mild",
  cloudy: "mild",
  overcast: "cool",
};

// Body type synonyms (expanded)
const bodyMap: Record<string, string> = {
  athletic: "athletic",
  slim: "slim",
  average: "average",
  curvy: "curvy",
  plus: "plus",
  "plus size": "plus",
  petite: "petite",
  tall: "tall",
  "slim thick": "curvy",
  "broad shoulders": "athletic",
  pear: "curvy",
  "pear-shaped": "curvy",
  hourglass: "curvy",
  rectangle: "slim",
  "inverted triangle": "athletic",
  "ectomorph (lean)": "slim",
  "mesomorph (muscular)": "athletic",
  "endomorph (curvy)": "curvy",
};

// ---------- Helper Functions ----------

function areClashing(colorA: string, colorB: string) {
  return CLASH_COLORS.some(
    ([a, b]) => (colorA === a && colorB === b) || (colorA === b && colorB === a)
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
  return combo.map((i) => i.id).sort().join(",");
}

// Get category group (for bonuses)
function getCategoryGroup(cat: string) {
  const lower = cat.toLowerCase();
  for (const group of Object.keys(CATEGORY_GROUPS) as GroupKey[]) {
    if (CATEGORY_GROUPS[group].includes(lower)) return group;
  }
  return "";
}

function avg(arr: number[]) {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function normalizeOccasion(o?: string) {
  if (!o) return undefined;
  const key = o.trim().toLowerCase();
  return occasionMap[key] || o.toLowerCase();
}

function normalizeWeather(w?: string) {
  if (!w) return undefined;
  const key = w.trim().toLowerCase();
  return weatherMap[key] || w.toLowerCase();
}

function normalizeBody(b?: string) {
  if (!b) return undefined;
  const key = b.trim().toLowerCase();
  return bodyMap[key] || b.toLowerCase();
}

// Normalize color string to canonical family
function normalizeColorFamily(raw: string | undefined): string {
  if (!raw) return "Unknown";
  const c = raw.toLowerCase().trim();
  for (const fam in COLOR_FAMILIES) {
    if (COLOR_FAMILIES[fam].includes(c)) return fam;
  }
  // try loose contains (e.g., "hot pink" → Pink)
  for (const fam in COLOR_FAMILIES) {
    if (COLOR_FAMILIES[fam].some((s) => c.includes(s))) return fam;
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
      const a = fams[i],
        b = fams[j];

      // neutrals make most things better
      const isNeutral = (x: string) =>
        ["Black", "White", "Gray", "Brown", "Navy"].includes(x);
      if (isNeutral(a) || isNeutral(b)) neutralBoosts++;

      // complement check
      if (COMPLEMENTS[a]?.includes(b) || COMPLEMENTS[b]?.includes(a))
        complementHits++;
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
function safeCosSim(
  a: number[] | null | undefined,
  b: number[] | null | undefined
): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || b.length === 0)
    return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0,
    ma = 0,
    mb = 0;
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
  const relevant = history.filter(
    (h) => h.liked && normalizeOccasion(h.occasion) === target
  );
  if (relevant.length === 0) return null;

  const vectors: number[][] = [];
  for (const h of relevant) {
    const items = h.outfitIds
      .map((id) => wardrobe.find((w) => w.id === id))
      .filter(Boolean) as WardrobeItem[];
    if (!items.length) continue;
    const desc = items
      .map((i) => `${i.category} ${normalizeColorFamily(i.color)}`)
      .join(" ");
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

/** Build a concise natural-language description for a combo for embeddings. */
function comboDescription(combo: WardrobeItem[]) {
  const parts = combo.map(
    (i) => `${i.category} ${normalizeColorFamily(i.color)}`
  );
  return parts.join(" ");
}

/** Formality fitness (0..1) given an occasion & item formalities. */
function occasionFit(items: WardrobeItem[], occasion?: string): number {
  if (!occasion) return 0.6;
  const need: Record<string, WardrobeItem["formality"][]> = {
    work: ["business", "smart-casual"],
    date: ["smart-casual", "formal", "business"],
    formal: ["formal", "business"],
    casual: ["casual", "smart-casual"],
    travel: ["casual", "smart-casual"],
    athleisure: ["casual"],
  };
  const target = need[occasion] || ["casual", "smart-casual"];

  let hits = 0,
    seen = 0;
  for (const it of items) {
    if (!it.formality) continue;
    seen += 1;
    if (target.includes(it.formality)) hits += 1;
  }
  if (!seen) return 0.65;
  return hits / seen;
}

/** Weather fitness (0..1) using simple heuristics + item attributes.
 *  NOTE: This is a *soft* preference; it never hard-filters outfits.
 */
function weatherFit(items: WardrobeItem[], weather?: string): number {
  if (!weather) return 0.6;

  const warmish = (i: WardrobeItem) =>
    i.weight !== "heavy" && (i.breathability === "mid" || i.breathability === "high");
  const coldish = (i: WardrobeItem) => i.weight === "heavy" || i.insulated;
  const rainSafe = (i: WardrobeItem) =>
    i.waterproof || /leather/i.test(i.material || "");

  const roles = items.map((i) => getCategoryGroup(i.category));
  const hasOuter = roles.includes("outerwear");

  let score = 0.6;
  if (weather === "hot" || weather === "warm") {
    const penalties = items.filter((i) => i.weight === "heavy" || i.insulated).length;
    const rewards = items.filter(warmish).length;
    score = Math.max(0.2, 0.5 + rewards * 0.12 - penalties * 0.18);
  } else if (weather === "mild" || weather === "windy" || weather === "cool") {
    const rewards = items.filter((i) => i.weight !== "heavy").length;
    score = Math.min(1, 0.6 + rewards * 0.06);
  } else if (weather === "cold") {
    const rewards = (hasOuter ? 0.2 : 0) + items.filter(coldish).length * 0.12;
    score = Math.min(1, 0.55 + rewards);
  } else if (weather === "rainy") {
    const rewards = items.filter(rainSafe).length * 0.12 + (hasOuter ? 0.1 : 0);
    const shoePenalty = items.some(
      (i) =>
        getCategoryGroup(i.category) === "shoes" &&
        /suede|canvas/i.test(i.material || "")
    )
      ? 0.15
      : 0;
    score = Math.min(1, 0.55 + rewards - shoePenalty);
  }
  return Math.max(0, Math.min(1, score));
}

/** Role completeness: enforce (top+bottom+shoes) OR (dress+shoes). */
function roleCompleteness(items: WardrobeItem[]): number {
  const groups = new Set(items.map((i) => getCategoryGroup(i.category)));
  const hasDress = groups.has("dresses");
  const hasTop = groups.has("tops");
  const hasBottom = groups.has("bottoms");
  const hasShoes = groups.has("shoes");
  const hasOuter = groups.has("outerwear");
  const hasAcc = groups.has("accessories");

  if (hasDress) {
    let s = hasShoes ? 1 : 0.6;
    if (hasOuter) s += 0.08;
    if (hasAcc) s += 0.06;
    return Math.min(1, s);
  }

  let s = (hasTop ? 0.34 : 0) + (hasBottom ? 0.34 : 0) + (hasShoes ? 0.28 : 0);
  if (hasOuter) s += 0.04;
  if (hasAcc) s += 0.02;
  return Math.min(1, s);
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
  skipPatterns: string[] = ["plaid", "stripe", "animal print"]
): Promise<WardrobeItemWithScore[][]> {
  // Normalize inputs
  const nOccasion = normalizeOccasion(occasion);
  const nWeather = normalizeWeather(weather);
  const nBody = normalizeBody(bodyType);

  // Build user vector (fallback always consistent length)
  const userText = `${skinTone} ${nBody ?? ""} ${nOccasion ?? ""} ${
    nWeather ?? ""
  } ${season}`.trim();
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

  // Group wardrobe (case-insensitive match)
  const getByGroup = (group: GroupKey) =>
    wardrobe.filter((item) =>
      CATEGORY_GROUPS[group].includes(item.category.toLowerCase())
    );

  const tops = getByGroup("tops");
  const bottoms = getByGroup("bottoms");
  const shoes = getByGroup("shoes");
  const outerwear = getByGroup("outerwear");
  const dresses = getByGroup("dresses");
  const accessories = getByGroup("accessories");

  // --------- Build Combos (2–5 items) ---------
  const combos: WardrobeItem[][] = [];
  const addCombo = (items: WardrobeItem[]) => {
    // Ensure 2–5 items, no duplicates by id
    const uniqIds = new Set(items.map((i) => i.id));
    if (uniqIds.size !== items.length) return;
    if (items.length < 2 || items.length > 5) return;

    // Enforce role completeness pre-check
    if (roleCompleteness(items) < 0.6) return;

    combos.push(items);
  };

  // Dresses route (dress + shoes + outerwear? + accessory?)
  for (const dress of dresses) {
    for (const shoe of shoes) {
      if (shoe.id === dress.id) continue;

      const base = [dress, shoe];
      // outerwear variants
      for (const out of outerwear) {
        if (new Set([dress.id, shoe.id]).has(out.id)) continue;
        // + accessory
        for (const acc of accessories) {
          if (new Set([dress.id, shoe.id, out.id]).has(acc.id)) continue;
          addCombo([dress, shoe, out, acc]);
        }
        addCombo([dress, shoe, out]);
      }

      // accessory only
      for (const acc of accessories) {
        if (new Set([dress.id, shoe.id]).has(acc.id)) continue;
        addCombo([dress, shoe, acc]);
      }

      addCombo(base);
    }
  }

  // Separates (top + bottom (+ shoes) (+ outerwear) (+ accessory))
  for (const top of tops) {
    for (const bottom of bottoms) {
      if (top.id === bottom.id) continue;

      // shoes can be optional but preferred
      const shoeOptions: (WardrobeItem | null)[] =
        shoes.length > 0 ? shoes : [null];

      for (const shoe of shoeOptions) {
        if (shoe && (shoe.id === top.id || shoe.id === bottom.id)) continue;

        const outOpts: (WardrobeItem | null)[] =
          outerwear.length > 0 ? outerwear : [null];
        for (const out of outOpts) {
          if (out && new Set([top.id, bottom.id, shoe?.id]).has(out.id)) continue;

          const accOpts: (WardrobeItem | null)[] =
            accessories.length > 0 ? accessories : [null];
          for (const acc of accOpts) {
            if (acc && new Set([top.id, bottom.id, shoe?.id, out?.id]).has(acc.id))
              continue;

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

  // --------- Filter: Not recently worn, not disliked, not incomplete ---------
  const today = Date.now();
  const recentKeys = new Set(
    history
      .filter(
        (h) =>
          (today - new Date(h.date).getTime()) / (1000 * 60 * 60 * 24) < skipDays
      )
      .map((h) => h.outfitIds.slice().sort().join(","))
  );

  const statementPattern = (i: WardrobeItem) => {
    const txt = `${i.aiRawCategory ?? ""} ${i.aiRawColor ?? ""} ${i.pattern ?? ""}`
      .toLowerCase()
      .trim();
    return skipPatterns.some((p) => txt.includes(p));
  };

  // --------- Score all combos ---------
  const uniqueKeysSeen = new Set<string>();
  const scored: WardrobeItemWithScore[][] = await Promise.all(
    combos.map(async (combo) => {
      const key = outfitKey(combo);
      if (uniqueKeysSeen.has(key)) return [];
      uniqueKeysSeen.add(key);

      // base filters
      if (recentKeys.has(key)) return [];
      if (combo.some((i) => dislikes.includes(i.id))) return [];
      if (combo.some((i) => !i.id || !i.category || !i.color || !i.imageUrl))
        return [];

      // Prevent two "statement" patterns in one outfit
      if (combo.filter(statementPattern).length > 1) return [];

      // No duplicate exact categories (e.g., two "jeans")
      const catSet = new Set(combo.map((i) => i.category.toLowerCase()));
      if (catSet.size < combo.length) return [];

      // --------- Color Harmony (strong weight) ---------
      const harmony = colorCompatibilityScore(combo.map((i) => i.color)); // 0..1

      // Shoes & outerwear situational bonuses
      const shoesBonus = combo.some((i) => getCategoryGroup(i.category) === "shoes")
        ? 1.08
        : 1.0;
      const outerwearBonus =
        (season === "Fall" || season === "Winter") &&
        combo.some((i) => getCategoryGroup(i.category) === "outerwear")
          ? 1.06
          : 1.0;

      // AI item-level confidence (use lowest item to avoid weak links)
      const minConf = Math.min(
        ...combo.map((i) => (typeof i.confidence === "number" ? i.confidence : 0.6))
      );

      // Favorite boost
      const favoriteBonus = combo.some((i) => i.isFavorite) ? 1.12 : 1.0;

      // User feedback: outfit was liked previously? (bonus)
      let feedbackBonus = 1.0;
      const matchHistory = history.find(
        (h) => h.outfitIds.slice().sort().join(",") === key
      );
      if (matchHistory?.liked) feedbackBonus = 1.08;

      // Occasion & weather fits
      const occFit = occasionFit(combo, nOccasion);
      const wthrFit = weatherFit(combo, nWeather);

      // --------- USER LEARNING: Vector similarity ---------
      let vecSim = 0;
      try {
        // Use existing item vector if provided; otherwise use embedding of the description
        let outfitVector: number[] | null = null;
        const anyVector = combo.find((i) => Array.isArray(i.vector) && i.vector.length);
        if (anyVector) {
          // Average available item vectors to single outfit vector
          const vectors = combo
            .map((i) => i.vector)
            .filter((v): v is number[] => Array.isArray(v) && v.length > 0);
          const dim = vectors[0]?.length || DEFAULT_EMBEDDING_DIM;
          outfitVector = Array.from({ length: dim }, (_, idx) =>
            vectors.reduce((s, v) => s + (v[idx] ?? 0), 0) / vectors.length
          );
        } else {
          const outfitDesc = comboDescription(combo);
          outfitVector = await getEmbeddingCached(outfitDesc);
        }

        // Call imported function for parity (result ignored in favor of safe version)
        const _compat = computeCosineSimilarity(userVector, outfitVector!);
        const userSim = safeCosSim(userVector, outfitVector);

        let occasionSim = 0;
        if (occasionVector) {
          occasionSim = safeCosSim(occasionVector, outfitVector);
        }
        // Weighted blend: 65% user profile, 35% occasion memory
        vecSim = occasionVector ? userSim * 0.65 + occasionSim * 0.35 : userSim;
      } catch {
        vecSim = 0;
      }

      // Penalties
      let penalty = 1.0;

      // Seasonal / weather soft penalty (instead of hard bans)
      const isColdWeather =
        nWeather === "cold" ||
        nWeather === "cool" ||
        (!nWeather && season === "Winter");
      const isHotWeather =
        nWeather === "hot" ||
        nWeather === "warm" ||
        (!nWeather && season === "Summer");

      const hasBareLegs = combo.some((i) =>
        ["shorts", "skirt", "mini skirt", "board shorts", "cycling shorts"].includes(
          i.category.toLowerCase()
        )
      );
      const hasHeavyOuter = combo.some((i) =>
        ["coat", "parka", "overcoat", "puffer"].includes(i.category.toLowerCase())
      );
      const isDressyOccasion =
        nOccasion === "formal" || nOccasion === "work" || nOccasion === "date";

      // Cold but bare legs → nudge down, don't delete
      if (isColdWeather && hasBareLegs) penalty *= 0.9;
      // Very hot but heavy coat → nudge down *unless* it's a dressy event
      if (isHotWeather && hasHeavyOuter && !isDressyOccasion) penalty *= 0.9;

      // Penalize very low confidence items
      if (minConf < 0.6) penalty *= 0.9;
      if (minConf < 0.5) penalty *= 0.85;

      // Over-accessorizing penalty (keep it clean)
      const accCount = combo.filter(
        (i) => getCategoryGroup(i.category) === "accessories"
      ).length;
      if (accCount > 1) penalty *= 0.92;

      // Role completeness (enforce core structure and subtly reward)
      const roleFit = roleCompleteness(combo);

      // Final score (0..1) — tuned weights; all components clamped
      const scoreRaw =
        // learning
        Math.max(0, Math.min(1, vecSim)) * 0.32 +
        // aesthetics
        Math.max(0, Math.min(1, harmony)) * 0.24 +
        // context
        Math.max(0, Math.min(1, occFit)) * 0.14 +
        Math.max(0, Math.min(1, wthrFit)) * 0.14 +
        // structure
        Math.max(0, Math.min(1, roleFit)) * 0.08 +
        // tastes & signals
        (favoriteBonus - 1) * 0.08 +
        (feedbackBonus - 1) * 0.06 +
        // reliability
        Math.max(0, Math.min(1, minConf)) * 0.04;

      const safeScore = Number.isFinite(scoreRaw) ? scoreRaw : 0;
      const finalScore = Math.max(0, Math.min(1, safeScore)) * penalty * shoesBonus * outerwearBonus;

      return combo.map((item) => ({
        ...item,
        score: finalScore,
      }));
    })
  );

  // Remove empties & ensure completeness
  const validCombos = scored.filter(
    (arr) =>
      arr.length > 0 &&
      arr.every((i) => i.id && i.category && i.color && i.imageUrl)
  );

  // Sort by avg score, highest first
  validCombos.sort((a, b) => avg(b.map((x) => x.score)) - avg(a.map((x) => x.score)));

  // --------- Fallbacks ---------
  if (validCombos.length === 0) {
    const pairs: WardrobeItemWithScore[][] = [];

    const safePick = (a: WardrobeItem, b: WardrobeItem) => {
      const base = 0.55;
      const harmony = colorCompatibilityScore([a.color, b.color]) * 0.25;
      const fav = a.isFavorite || b.isFavorite ? 0.05 : 0;
      const shoe =
        getCategoryGroup(a.category) === "shoes" ||
        getCategoryGroup(b.category) === "shoes"
          ? 0.05
          : 0;
      const occ = occasionFit([a, b], nOccasion) * 0.05;
      const wth = weatherFit([a, b], nWeather) * 0.05;

      const score = Math.max(0, Math.min(1, base + harmony + fav + shoe + occ + wth));
      return [{ ...a, score }, { ...b, score }];
    };

    // Prefer classic safe combos using simple family complements
    for (const top of tops) {
      for (const bottom of bottoms) {
        if (top.id !== bottom.id) pairs.push(safePick(top, bottom));
      }
    }
    for (const d of dresses) {
      for (const s of shoes) {
        if (d.id !== s.id) pairs.push(safePick(d, s));
      }
    }
    for (const btm of bottoms) {
      for (const s of shoes) {
        if (btm.id !== s.id) pairs.push(safePick(btm, s));
      }
    }

    // De-dup & cap 5
    const seen = new Set<string>();
    const uniquePairs = pairs.filter((p) => {
      const k = outfitKey(p);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    return uniquePairs.slice(0, 5);
  }

  // cap results at 5
  return validCombos.slice(0, 5);
}
