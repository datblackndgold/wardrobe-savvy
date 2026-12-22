import type { TryOnItemSnapshot } from "./saveTryOn.ts";

/** Build a Firestore-safe snapshot before uploading any photos. */
export function serializeTryOnItems(items: TryOnItemSnapshot[]): TryOnItemSnapshot[] {
  if (!items?.length) throw new Error("Pick at least one item.");
  const seen = new Set<string>();
  return items.map((item) => {
    if (!item.id || !item.imageUrl || seen.has(item.id)) throw new Error("Invalid or duplicate clothing item.");
    seen.add(item.id);
    const transform = item.transform;
    if (!transform || ![transform.x, transform.y, transform.scale, transform.rotation, transform.opacity]
      .every(Number.isFinite) || transform.scale <= 0 || transform.opacity < 0 || transform.opacity > 1) {
      throw new Error("Adjust or reset the item before saving.");
    }
    return {
      id: item.id,
      imageUrl: item.imageUrl,
      ...(typeof item.category === "string" ? { category: item.category } : {}),
      ...(typeof item.color === "string" ? { color: item.color } : {}),
      ...(typeof item.confidence === "number" && Number.isFinite(item.confidence)
        ? { confidence: Math.max(0, Math.min(1, item.confidence)) } : {}),
      transform: { x: transform.x, y: transform.y, scale: transform.scale,
        rotation: transform.rotation, opacity: transform.opacity },
    };
  });
}
