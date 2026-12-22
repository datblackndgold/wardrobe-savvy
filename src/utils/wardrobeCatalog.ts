import type { WardrobeItem } from "../types/types.ts";
import { getCategoryGroup, normalizeCategory } from "./clothingCategories.ts";

export const WARDROBE_FILTERS = [
  "All", "Tops", "Bottoms", "Shoes", "Layers", "One-piece", "Accessories", "Other",
] as const;
export type WardrobeFilter = (typeof WARDROBE_FILTERS)[number];
export type WardrobeSort = "recent" | "category" | "favorites";

const labels: Record<string, WardrobeFilter> = {
  tops: "Tops", bottoms: "Bottoms", shoes: "Shoes", outerwear: "Layers",
  dresses: "One-piece", accessories: "Accessories", unknown: "Other",
};

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

/** Preserve item metadata and use the Firestore document ID as the source of truth. */
export function normalizeWardrobeItem(id: string, data: Record<string, unknown>): WardrobeItem {
  return {
    ...data,
    id,
    category: normalizeCategory(data.category) || "uncategorized",
    color: text(data.color) || "Unspecified",
    imageUrl: text(data.imageUrl) || text(data.downloadUrl) || text(data.photoUrl),
  };
}

export function wardrobeFilterFor(item: WardrobeItem): WardrobeFilter {
  return labels[getCategoryGroup(item.category)];
}

function createdAtMillis(value: unknown): number {
  if (value && typeof (value as { toMillis?: unknown }).toMillis === "function") {
    const millis = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(millis) ? millis : 0;
  }
  const millis = value instanceof Date ? value.getTime()
    : typeof value === "number" ? value
    : typeof value === "string" ? Date.parse(value) : 0;
  return Number.isFinite(millis) ? millis : 0;
}

/** Search all words across labels, brand, name and tags without mutating the live list. */
export function filterWardrobe(
  items: WardrobeItem[], search: string, filter: WardrobeFilter, sort: WardrobeSort,
): WardrobeItem[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (filter !== "All" && wardrobeFilterFor(item) !== filter) return false;
    const tags = Array.isArray(item.tags) ? item.tags.filter((tag: unknown) => typeof tag === "string") : [];
    const haystack = [item.category, item.color, text(item.brand), text(item.name), ...tags]
      .join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  }).sort((a, b) => {
    if (sort === "favorites" && !!a.isFavorite !== !!b.isFavorite) return a.isFavorite ? -1 : 1;
    if (sort === "category") {
      const byCategory = a.category.localeCompare(b.category);
      if (byCategory) return byCategory;
    }
    return createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt);
  });
}
