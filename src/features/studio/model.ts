import type { WardrobeItem } from "../../types/types.ts";
import { getCategoryGroup, normalizeCategory, isAvailableItem } from "../../utils/clothingCategories.ts";
import { buildOutfitCandidates } from "../../utils/outfitCandidates.ts";
import { dateFromKey, localDateKey, shiftDateKey } from "../../utils/dateKey.ts";

export type StudioDoc = { id: string; [key: string]: any };
export type CareStatus = "clean" | "laundry" | "repair";
export type ItemStatus = "active" | "archived" | "donated" | "sold";
export type CollectionKind = "capsule" | "trip";
export type Climate = "mild" | "warm" | "cold" | "rainy";
export const STUDIO_COLLECTIONS = ["wardrobeItems", "usageLogs", "purchases", "styleCollections", "wearDiary", "wishlist", "outfitCalendar"] as const;
export type StudioCollection = (typeof STUDIO_COLLECTIONS)[number];
export type StudioData = Record<StudioCollection, StudioDoc[]>;
export function emptyStudioData(): StudioData {
  return { wardrobeItems: [], usageLogs: [], purchases: [], styleCollections: [], wearDiary: [], wishlist: [], outfitCalendar: [] };
}
export const ESSENTIALS = ["Underwear", "Socks", "Sleepwear", "Toiletries", "Chargers", "Travel documents"] as const;

export function timestampMillis(value: any): number {
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  const parsed = typeof value === "string" || typeof value === "number" ? new Date(value).getTime() : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}
export function availableForStyling(item: WardrobeItem): boolean {
  return isAvailableItem(item) && !!item.imageUrl;
}
export function usageDate(log: StudioDoc): string | null {
  try { if (typeof log.dateKey === "string") { dateFromKey(log.dateKey); return log.dateKey; }
    const millis = timestampMillis(log.timestamp); return millis ? localDateKey(new Date(millis)) : null;
  } catch { return null; }
}
export function itemUsage(item: WardrobeItem, logs: StudioDoc[], today = localDateKey()) {
  const days = new Set(logs.filter((log) => log.itemId === item.id).map(usageDate)
    .filter((key): key is string => !!key && key <= today));
  const lastWorn = [...days].sort().at(-1) || null;
  const raw = Number(item.wearCount ?? item.timesWorn ?? 0);
  return { wears: Math.max(Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0, days.size), lastWorn, days };
}
export function wardrobeMetrics(items: WardrobeItem[], logs: StudioDoc[], purchases: StudioDoc[], today = localDateKey()) {
  const active = items.filter((item) => !item.status || item.status === "active");
  const rows = active.map((item) => ({ item, ...itemUsage(item, logs, today) }));
  const worn = rows.filter((row) => row.wears > 0).length;
  const totals: Record<string, number> = {};
  purchases.forEach((purchase) => {
    if (Number.isSafeInteger(purchase.priceCents) && purchase.priceCents >= 0 && /^[A-Z]{3}$/.test(purchase.currency || "")) {
      totals[purchase.currency] = (totals[purchase.currency] || 0) + purchase.priceCents;
    }
  });
  const loggedDays = new Set(logs.map(usageDate).filter((key): key is string => !!key && key <= today && key >= shiftDateKey(today, -29)));
  return { total: items.length, active: active.length, available: active.filter(availableForStyling).length,
    laundry: active.filter((item) => item.careStatus === "laundry").length,
    rotation: active.length ? Math.round(worn / active.length * 100) : 0,
    neverWorn: rows.filter((row) => !row.wears).length, loggedDays: loggedDays.size, totals,
    rediscover: rows.filter((row) => availableForStyling(row.item)).sort((a, b) => a.wears - b.wears || (a.lastWorn || "").localeCompare(b.lastWorn || "")).slice(0, 4),
  };
}
export function purchaseForItem(id: string, purchases: StudioDoc[]): StudioDoc | undefined {
  return purchases.filter((purchase) => purchase.itemId === id && Number.isSafeInteger(purchase.priceCents))
    .sort((a, b) => timestampMillis(b.purchasedAt) - timestampMillis(a.purchasedAt))[0];
}
export function money(cents: number, currency = "USD"): string {
  const value = Number.isFinite(cents) ? cents / 100 : 0;
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value); }
  catch { return `${currency} ${value.toFixed(2)}`; }
}
export function parsePrice(value: string): number {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim())) throw new Error("Enter a price with up to two decimal places.");
  const [whole, fraction = ""] = value.trim().split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > 100000000) throw new Error("Price is too large.");
  return cents;
}
export function validateIds(ids: string[], max = 100): string[] {
  if (!Array.isArray(ids) || ids.length > max || ids.some((id) => typeof id !== "string" || !id || id.length > 160 || id.includes("/"))) {
    throw new Error(`Choose up to ${max} valid wardrobe items.`);
  }
  return [...new Set(ids)];
}
export function validateWear(dateKey: string, slot: string, ids: string[], today = localDateKey()) {
  dateFromKey(dateKey);
  if (dateKey > today) throw new Error("Use the outfit planner for future dates.");
  if (!["day", "evening"].includes(slot)) throw new Error("Choose day or evening.");
  const itemIds = validateIds(ids, 12);
  if (!itemIds.length) throw new Error("Choose at least one item.");
  return { dateKey, slot, itemIds, id: `${dateKey}_${slot}` };
}

export function packingPlan(items: WardrobeItem[], days: number, climate: Climate, laundry = false, dresses = false) {
  if (!Number.isInteger(days) || days < 1 || days > 60) throw new Error("Choose a trip from 1 to 60 days.");
  const eligible = items.filter(availableForStyling);
  const picked: WardrobeItem[] = [];
  const need: string[] = [];
  const take = (group: string, count: number, required: boolean) => {
    const choices = eligible.filter((item) => getCategoryGroup(item.category) === group).sort((a, b) => {
      const score = (item: WardrobeItem) => {
        const heavy = item.weight === "heavy" || /coat|parka|puffer|wool/.test(`${item.category} ${item.material || ""}`.toLowerCase());
        return (climate === "warm" ? -Number(heavy) : climate === "cold" ? Number(heavy) : 0) * 5 + Number(!!item.isFavorite);
      };
      return score(b) - score(a) || a.id.localeCompare(b.id);
    });
    picked.push(...choices.slice(0, count));
    if (required && choices.length < count) need.push(`${count - choices.length} more ${group === "dresses" ? "one-piece outfits" : group}`);
  };
  const clothingDays = laundry ? Math.min(days, 4) : days;
  if (dresses) take("dresses", Math.min(5, Math.ceil(clothingDays / 2)), true);
  else { take("tops", Math.min(5, Math.ceil(clothingDays / 2)), true); take("bottoms", Math.min(3, Math.ceil(clothingDays / 3)), true); }
  take("shoes", days > 3 ? 2 : 1, true);
  if (climate === "cold" || climate === "rainy") take("outerwear", 1, true);
  take("accessories", 1, false);
  return { itemIds: picked.map((item) => item.id), gaps: need,
    essentials: ESSENTIALS.map((label) => ({ label, quantity: ["Underwear", "Socks"].includes(label) ? Math.min(clothingDays + 1, 61) : 1 })) };
}

export function wishlistFit(wish: { id: string; category: string; color: string }, items: WardrobeItem[]) {
  const available = items.filter(availableForStyling);
  const category = normalizeCategory(wish.category);
  const duplicates = items.filter((item) => normalizeCategory(item.category) === category && item.color.trim().toLowerCase() === wish.color.trim().toLowerCase());
  const hypothetical: WardrobeItem = { id: `wishlist-${wish.id}`, category, color: wish.color, imageUrl: "wishlist-preview" };
  const combinations = buildOutfitCandidates([...available, hypothetical], [hypothetical.id], 128);
  return { duplicates, combinations, capped: combinations.length >= 128 };
}

export function parseStyleBrief(text: string): { brief: string; occasion?: "Business" | "Formal" | "Athletic" | "Party" | "Casual"; weather?: "rainy" | "cold" | "hot" } {
  const brief = text.trim().slice(0, 500);
  const occasion = /office|work|business|meeting|interview/i.test(brief) ? "Business"
    : /wedding|formal|black tie/i.test(brief) ? "Formal" : /gym|workout|athletic|running/i.test(brief) ? "Athletic"
    : /party|celebration/i.test(brief) ? "Party" : /casual|weekend|everyday/i.test(brief) ? "Casual" : undefined;
  const weather = /rain|wet/i.test(brief) ? "rainy" : /cold|snow|winter|freezing/i.test(brief) ? "cold"
    : /hot|summer|heat/i.test(brief) ? "hot" : undefined;
  return { brief, occasion, weather };
}

/** Escape spreadsheet formulas as well as CSV delimiters when exporting user-entered labels. */
export function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
export function wardrobeCsv(items: WardrobeItem[], logs: StudioDoc[], purchases: StudioDoc[]): string {
  const rows: unknown[][] = [["id", "category", "color", "brand", "size", "status", "careStatus", "wears", "lastWorn", "priceCents", "currency", "costPerWearCents"]];
  items.forEach((item) => {
    const { wears, lastWorn } = itemUsage(item, logs);
    const purchase = purchaseForItem(item.id, purchases);
    rows.push([item.id, item.category, item.color, item.brand || "", item.size || "", item.status || "active", item.careStatus || "clean", wears, lastWorn || "", purchase?.priceCents ?? "", purchase?.currency || "", purchase && wears ? Math.round(purchase.priceCents / wears) : ""]);
  });
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
