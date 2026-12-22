import type { WardrobeItem } from "./matching.ts";
import { getCategoryGroup, type CategoryGroup } from "./clothingCategories.ts";

type Option = WardrobeItem | null;
type Route = Option[][];

/** Sample the combination space before scoring, keeping memory bounded for large closets. */
export function buildOutfitCandidates(
  wardrobe: WardrobeItem[], seedItemIds: string[] = [], maxCandidates = 512,
): WardrobeItem[][] {
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1) return [];
  const groups: Record<CategoryGroup, WardrobeItem[]> = {
    tops: [], bottoms: [], shoes: [], outerwear: [], dresses: [], accessories: [],
  };
  for (const item of wardrobe) {
    const group = getCategoryGroup(item.category);
    if (group !== "unknown") groups[group].push(item);
  }

  const layers: Option[] = [null, ...groups.outerwear];
  const accessories: Option[] = [null, ...groups.accessories];
  let routes: Route[] = [
    [groups.tops, groups.bottoms, groups.shoes.length ? groups.shoes : [null], layers, accessories],
    [groups.dresses, groups.shoes, layers, accessories],
  ].filter((route) => route.every((options) => options.length));

  // A tip's seed must participate before the result cap, including seeds that are optional layers.
  const seeds = new Set(seedItemIds);
  if (seeds.size) {
    routes = routes.flatMap((route) => route.flatMap((options, index) => {
      const focused = options.filter((item) => item && seeds.has(item.id));
      return focused.length ? [route.map((group, i) => i === index ? focused : group)] : [];
    }));
  }

  const result: WardrobeItem[][] = [];
  const seen = new Set<string>();
  for (let routeIndex = 0; routeIndex < routes.length; routeIndex++) {
    const route = routes[routeIndex];
    const total = route.reduce((count, options) => count * options.length, 1);
    const budget = Math.ceil((maxCandidates - result.length) / (routes.length - routeIndex));
    const count = Math.min(total, budget);
    for (let sample = 0; sample < count; sample++) {
      let cursor = Math.floor(sample * total / count);
      const combo: WardrobeItem[] = [];
      for (let i = route.length - 1; i >= 0; i--) {
        const item = route[i][cursor % route[i].length];
        cursor = Math.floor(cursor / route[i].length);
        if (item) combo.unshift(item);
      }
      const ids = combo.map((item) => item.id);
      const key = ids.slice().sort().join(",");
      if (combo.length < 2 || new Set(ids).size !== ids.length || seen.has(key)) continue;
      seen.add(key);
      result.push(combo);
    }
  }
  return result;
}

/** Fixed worker pool: preserve input order and avoid a request per combination at once. */
export async function mapWithConcurrency<T, R>(
  items: T[], concurrency: number, mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("Invalid concurrency");
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index]);
    }
  }));
  return results;
}

/** Share one request limit across overlapping generations, not just a single worker pool. */
export function createConcurrencyLimiter(concurrency: number) {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("Invalid concurrency");
  let active = 0;
  const queue: Array<() => void> = [];
  return function limit<R>(task: () => Promise<R>): Promise<R> {
    return new Promise<R>((resolve, reject) => {
      const run = async () => {
        active++;
        try { resolve(await task()); }
        catch (error) { reject(error); }
        finally { active--; queue.shift()?.(); }
      };
      if (active < concurrency) void run();
      else queue.push(run);
    });
  };
}
