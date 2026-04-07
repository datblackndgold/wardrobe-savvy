// src/utils/moodStyle.ts

export type MoodKey =
  | "confident"
  | "cozy"
  | "minimal"
  | "bold"
  | "romantic"
  | "streetwear"
  | "formal"
  | "athletic"
  | "neutral";

export const MOOD_OPTIONS: MoodKey[] = [
  "confident",
  "cozy",
  "minimal",
  "bold",
  "romantic",
  "streetwear",
  "formal",
  "athletic",
  "neutral",
];

export type MoodRule = {
  label: string;

  // category keywords that increase mood score
  preferCategoryKeywords: string[];

  // category keywords that reduce mood score
  avoidCategoryKeywords?: string[];

  // color keywords that increase mood score
  preferColors: string[];

  // color keywords that reduce mood score
  avoidColors?: string[];

  // weight tuning (lets you make mood influence stronger later)
  categoryWeight?: number; // default 1
  colorWeight?: number; // default 1
};

export const MOOD_RULES: Record<MoodKey, MoodRule> = {
  confident: {
    label: "Confident",
    preferCategoryKeywords: ["blazer", "jacket", "coat", "boot", "heel", "dress", "button", "shirt"],
    preferColors: ["black", "navy", "red", "white"],
    categoryWeight: 1.2,
    colorWeight: 1.1,
  },
  cozy: {
    label: "Cozy",
    preferCategoryKeywords: ["hoodie", "sweater", "cardigan", "jogger", "sweat", "beanie"],
    preferColors: ["cream", "beige", "tan", "brown", "gray", "white"],
    categoryWeight: 1.3,
    colorWeight: 1.0,
  },
  minimal: {
    label: "Minimal",
    preferCategoryKeywords: ["tee", "t-shirt", "shirt", "top", "pants", "jeans", "sneaker", "loafer"],
    preferColors: ["black", "white", "gray", "navy", "beige"],
    avoidColors: ["neon", "lime", "hot pink"],
    categoryWeight: 1.0,
    colorWeight: 1.4,
  },
  bold: {
    label: "Bold",
    preferCategoryKeywords: ["jacket", "coat", "boot", "sneaker", "shirt", "dress"],
    preferColors: ["red", "yellow", "orange", "hot pink", "purple", "green", "blue"],
    categoryWeight: 1.0,
    colorWeight: 1.6,
  },
  romantic: {
    label: "Romantic",
    preferCategoryKeywords: ["dress", "skirt", "blouse", "heel", "cardigan"],
    preferColors: ["pink", "red", "lavender", "cream", "white"],
    categoryWeight: 1.2,
    colorWeight: 1.3,
  },
  streetwear: {
    label: "Streetwear",
    preferCategoryKeywords: ["hoodie", "graphic", "tee", "jacket", "sneaker", "cap", "beanie", "cargo"],
    preferColors: ["black", "white", "gray", "olive", "navy"],
    categoryWeight: 1.4,
    colorWeight: 0.9,
  },
  formal: {
    label: "Formal",
    preferCategoryKeywords: ["blazer", "suit", "dress", "button", "shirt", "tie", "trouser", "loafer", "heel"],
    avoidCategoryKeywords: ["hoodie", "jogger", "sweat"],
    preferColors: ["black", "navy", "white", "gray"],
    categoryWeight: 1.5,
    colorWeight: 1.0,
  },
  athletic: {
    label: "Athletic",
    preferCategoryKeywords: ["athletic", "running", "training", "short", "tank", "sneaker", "legging"],
    preferColors: ["black", "gray", "navy", "blue", "white"],
    categoryWeight: 1.6,
    colorWeight: 0.8,
  },
  neutral: {
    label: "Neutral",
    preferCategoryKeywords: ["tee", "shirt", "top", "pants", "jeans", "sneaker", "boot"],
    preferColors: ["black", "white", "gray", "beige", "tan", "brown", "navy"],
    categoryWeight: 1.0,
    colorWeight: 1.2,
  },
};

export type MoodScorableItem = {
  category?: string;
  color?: string;
};

function includesAny(haystack: string, needles: string[]) {
  const h = (haystack || "").toLowerCase();
  return needles.some((n) => h.includes(n.toLowerCase()));
}

export function scoreMoodForItem(item: MoodScorableItem, mood?: MoodKey) {
  if (!mood) return { score: 0, reasons: [] as string[] };

  const rule = MOOD_RULES[mood];
  const category = (item.category || "").toLowerCase();
  const color = (item.color || "").toLowerCase();

  const catW = rule.categoryWeight ?? 1;
  const colW = rule.colorWeight ?? 1;

  let score = 0;
  const reasons: string[] = [];

  if (category && includesAny(category, rule.preferCategoryKeywords)) {
    score += 2 * catW;
    reasons.push(`Fits ${rule.label} vibe (category)`);
  }
  if (rule.avoidCategoryKeywords?.length && category && includesAny(category, rule.avoidCategoryKeywords)) {
    score -= 2 * catW;
    reasons.push(`Less ${rule.label} (category clash)`);
  }

  if (color && includesAny(color, rule.preferColors)) {
    score += 2 * colW;
    reasons.push(`Matches ${rule.label} colors`);
  }
  if (rule.avoidColors?.length && color && includesAny(color, rule.avoidColors)) {
    score -= 2 * colW;
    reasons.push(`Color clashes with ${rule.label}`);
  }

  // keep it bounded
  score = Math.max(-4, Math.min(4, score));

  return { score, reasons };
}

export function scoreMoodForOutfit(items: MoodScorableItem[], mood?: MoodKey) {
  if (!mood) return { score: 0, reasons: [] as string[] };

  let total = 0;
  const reasons: string[] = [];

  for (const it of items) {
    const s = scoreMoodForItem(it, mood);
    total += s.score;
    reasons.push(...s.reasons);
  }

  // Outfit mood influence (bounded)
  total = Math.max(-8, Math.min(8, total));

  // de-dupe reasons
  const uniqueReasons = Array.from(new Set(reasons));

  return { score: total, reasons: uniqueReasons };
}
