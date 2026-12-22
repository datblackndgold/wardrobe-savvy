import { categoryMap } from "./categoryMap.ts";

// Use a widened type so .includes() accepts string safely.
export type CategoryGroup =
  | "tops"
  | "bottoms"
  | "shoes"
  | "outerwear"
  | "dresses"
  | "accessories";

export const CATEGORY_GROUPS: Record<CategoryGroup, string[]> = {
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
    "sweatshirt",
    "undershirt",
    "sports bra",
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
    "sweatpants",
    "tights",
    "compression tights",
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
    "slides",
    "boat shoes",
    "snow boots",
    "duck boots",
    "espadrilles",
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
    "backpack",
    "purse",
    "tote bag",
    "baseball cap",
    "bucket hat",
    "sun hat",
    "visor",
    "beret",
    "mittens",
    "earmuffs",
  ],
};

export function normalizeCategory(value: unknown): string {
  if (typeof value !== "string") return "";
  const key = value.trim().toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ");
  return categoryMap[key] || key;
}

export function getCategoryGroup(value: unknown): CategoryGroup | "unknown" {
  const category = normalizeCategory(value);
  for (const group of Object.keys(CATEGORY_GROUPS) as CategoryGroup[]) {
    if (CATEGORY_GROUPS[group].includes(category)) return group;
  }
  return "unknown";
}

export function isAvailableItem(item: { status?: unknown; careStatus?: unknown; [key: string]: unknown }): boolean {
  return (!item.status || item.status === "active") && (!item.careStatus || item.careStatus === "clean");
}
