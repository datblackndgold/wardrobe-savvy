// src/utils/keyExtractor.ts
export function keyById<T extends { id?: string; uid?: string; itemId?: string; timestamp?: any }>(
  prefix = "k"
) {
  return (item: T, index: number) => {
    if (item?.id) return String(item.id);
    if (item?.itemId) return String(item.itemId);
    if (item?.uid && item?.timestamp) return `${item.uid}-${String(item.timestamp)}`;
    if (item?.uid) return String(item.uid);
    // last-ditch fallback to avoid crashes (still unique)
    return `${prefix}-${index}`;
  };
}
