// src/utils/explanation.ts

export type OutfitItem = {
  category: string;
  color: string;
  score: number; // combined rule + vector score, 0–1
};

// Simple color families, aligned with matching.ts logic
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

const NEUTRAL_FAMILIES = ["Black", "White", "Gray", "Brown", "Navy"] as const;

function normalizeColorFamily(raw: string | undefined): string {
  if (!raw) return "Unknown";
  const c = raw.toLowerCase().trim();
  for (const fam in COLOR_FAMILIES) {
    if (COLOR_FAMILIES[fam].includes(c)) return fam;
  }
  // loose contains (e.g., "hot pink" → Pink)
  for (const fam in COLOR_FAMILIES) {
    if (COLOR_FAMILIES[fam].some((s) => c.includes(s))) return fam;
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function safeLower(value: string | undefined): string {
  if (!value) return "";
  return value.trim().toLowerCase();
}

/**
 * Build a human‐readable explanation for why an outfit was selected.
 * Uses the combined match score (0–1) as an AI confidence percentage.
 */
export function generateOutfitExplanation(
  outfit: OutfitItem[],
  skinTone: string,
  bodyType: string,
  occasion?: string,
  weather?: string
): string {
  const items = Array.isArray(outfit) ? outfit : [];

  if (items.length === 0) {
    return "This outfit was selected using your style profile and recent preferences.";
  }

  const bt = safeLower(bodyType) || "unique";
  const st = safeLower(skinTone) || "unique";

  let explanation = `Based on your ${bt} body type and ${st} skin tone, `;

  const occ = safeLower(occasion);
  const wthr = safeLower(weather);

  if (occ && wthr) {
    explanation += `this outfit is tuned for a ${occ} occasion in ${wthr} weather.`;
  } else if (occ) {
    explanation += `this outfit is tuned for a ${occ} occasion.`;
  } else if (wthr) {
    explanation += `this outfit is designed to work well in ${wthr} weather.`;
  } else {
    explanation += `this is a balanced everyday ensemble tailored to your profile.`;
  }

  // --- Color palette summary ---
  const families = items.map((i) => normalizeColorFamily(i.color));
  const uniqueFamilies = Array.from(new Set(families)).filter((f) => f !== "Unknown");

  const neutralFamilies = uniqueFamilies.filter((f) =>
    NEUTRAL_FAMILIES.includes(f as (typeof NEUTRAL_FAMILIES)[number])
  );
  const accentFamilies = uniqueFamilies.filter(
    (f) => !NEUTRAL_FAMILIES.includes(f as (typeof NEUTRAL_FAMILIES)[number])
  );

  if (neutralFamilies.length && accentFamilies.length) {
    explanation += ` The color palette uses neutrals like ${neutralFamilies.join(
      ", "
    )} as a base, with accent tones in ${accentFamilies.join(
      ", "
    )} to keep the outfit interesting without clashing.`;
  } else if (neutralFamilies.length && !accentFamilies.length) {
    explanation += ` The palette leans into clean neutrals (${neutralFamilies.join(
      ", "
    )}), making it easy to wear and match with the rest of your wardrobe.`;
  } else if (!neutralFamilies.length && accentFamilies.length) {
    explanation += ` The colors focus on bolder tones (${accentFamilies.join(
      ", "
    )}), giving you a more standout, expressive look.`;
  }

  // --- Overall AI confidence ---
  const avgScore =
    items.reduce((sum, item) => sum + (typeof item.score === "number" ? item.score : 0), 0) /
    items.length;
  const overallPct = Math.round(Math.max(0, Math.min(1, avgScore)) * 100);

  explanation += ` Overall AI confidence that this outfit fits your profile is about ${overallPct}%.`;

  // --- Per-item breakdown ---
  const itemLines = items
    .map((item) => {
      const safeScore = Math.max(0, Math.min(1, item.score ?? avgScore));
      const pct = Math.round(safeScore * 100);
      const category = item.category || "Item";
      const color = item.color || "unknown color";
      return `\n• ${category} (${color}) — AI match confidence within this outfit: ${pct}%`;
    })
    .join("");

  explanation += `\n\nHere’s how each piece contributes to the look:${itemLines}\n\nYou can always swap any piece with a similar color or category from your closet if you want to tweak the vibe while keeping the same overall balance.`;

  return explanation;
}
