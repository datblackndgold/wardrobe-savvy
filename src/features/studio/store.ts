import { collection, doc, getDocFromServer, runTransaction, serverTimestamp, setDoc, updateDoc,
  deleteDoc, arrayUnion, arrayRemove, Timestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { auth, db, storage } from "../../firebase.ts";
import { dateFromKey } from "../../utils/dateKey.ts";
import { normalizeCategory } from "../../utils/clothingCategories.ts";
import { validateWear, validateIds, ESSENTIALS, type CareStatus, type ItemStatus, type CollectionKind, type Climate } from "./model.ts";

function currentUid() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Sign in to save your changes.");
  return uid;
}
function label(value: string, name: string, max = 80) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Error(`Enter ${name} (up to ${max} characters).`);
  return value.trim();
}

/** Shared usage documents count an item once per local day, even across two outfits. */
export async function saveWearEntry(input: { dateKey: string; slot: "day" | "evening"; itemIds: string[]; note?: string }, remove = false) {
  const uid = currentUid();
  const checked = validateWear(input.dateKey, input.slot, remove ? ["delete"] : input.itemIds);
  if ((input.note?.length || 0) > 1000) throw new Error("Keep the note under 1,000 characters.");
  const entryRef = doc(db, "users", uid, "wearDiary", checked.id);
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(entryRef);
    const previousIds = validateIds(existing.data()?.itemIds || [], 12);
    const ids = remove ? [] : checked.itemIds;
    const affected = [...new Set([...previousIds, ...ids])];
    const records = await Promise.all(affected.map(async (id) => {
      const itemRef = doc(db, "users", uid, "wardrobeItems", id);
      const usageRef = doc(db, "users", uid, "usageLogs", `${checked.dateKey}_${id}`);
      return { id, itemRef, usageRef, item: await transaction.get(itemRef), usage: await transaction.get(usageRef) };
    }));
    if (auth.currentUser?.uid !== uid) throw new Error("Your account changed. Please try again.");
    const snapshots = ids.map((id) => {
      const item = records.find((record) => record.id === id)?.item;
      if (!item?.exists()) throw new Error("An item was removed. Refresh your wardrobe before saving.");
      const data = item.data();
      return { id, imageUrl: data.imageUrl || "", category: data.category || "uncategorized", color: data.color || "Unspecified" };
    });
    records.forEach(({ id, itemRef, usageRef, item, usage }) => {
      const wasTracked = Array.isArray(usage.data()?.diaryIds) ? usage.data()!.diaryIds as string[] : [];
      const next = wasTracked.filter((entryId) => entryId !== checked.id);
      if (ids.includes(id)) next.push(checked.id);
      if (next.length) transaction.set(usageRef, { uid, itemId: id, dateKey: checked.dateKey,
        diaryIds: next, timestamp: Timestamp.fromDate(dateFromKey(checked.dateKey)), source: "studio" });
      else if (usage.exists()) transaction.delete(usageRef);
      const delta = Number(next.length > 0) - Number(wasTracked.length > 0);
      if (item.exists() && delta) {
        const raw = Number(item.data().wearCount ?? item.data().timesWorn ?? 0);
        transaction.update(itemRef, { wearCount: Math.max(0, (Number.isFinite(raw) ? Math.floor(raw) : 0) + delta), updatedAt: serverTimestamp() });
      }
    });
    if (remove) transaction.delete(entryRef);
    else transaction.set(entryRef, { dateKey: checked.dateKey, slot: checked.slot, itemIds: ids, items: snapshots,
      note: input.note?.trim() || "", createdAt: existing.data()?.createdAt || serverTimestamp(), updatedAt: serverTimestamp() });
  });
}

export async function updateItemDetails(id: string, patch: { brand?: string; size?: string; material?: string; notes?: string; careStatus?: CareStatus; status?: ItemStatus; isFavorite?: boolean }) {
  validateIds([id]);
  const fields: Record<string, unknown> = { updatedAt: serverTimestamp() };
  for (const key of ["brand", "size", "material", "notes"] as const) {
    if (patch[key] !== undefined) {
      if (typeof patch[key] !== "string" || patch[key]!.length > (key === "notes" ? 1000 : 80)) throw new Error(`Check the ${key} field.`);
      fields[key] = patch[key]!.trim();
    }
  }
  if (patch.careStatus !== undefined) {
    if (!["clean", "laundry", "repair"].includes(patch.careStatus)) throw new Error("Choose a valid care status.");
    fields.careStatus = patch.careStatus;
  }
  if (patch.status !== undefined) {
    if (!["active", "archived", "donated", "sold"].includes(patch.status)) throw new Error("Choose a valid item status.");
    fields.status = patch.status;
  }
  if (patch.isFavorite !== undefined) fields.isFavorite = !!patch.isFavorite;
  await updateDoc(doc(db, "users", currentUid(), "wardrobeItems", id), fields);
}

export type CollectionInput = { id?: string; name: string; kind: CollectionKind; itemIds: string[]; notes?: string;
  destination?: string; startDate?: string; days?: number; climate?: Climate; laundry?: boolean; dresses?: boolean };
export async function saveCollection(input: CollectionInput): Promise<string> {
  const uid = currentUid();
  const itemIds = validateIds(input.itemIds);
  const name = label(input.name, "a collection name");
  if (!["capsule", "trip"].includes(input.kind)) throw new Error("Choose a capsule or trip.");
  if ((input.notes?.length || 0) > 1000) throw new Error("Keep collection notes under 1,000 characters.");
  if (input.kind === "trip") {
    dateFromKey(input.startDate || "");
    if (!Number.isInteger(input.days) || input.days! < 1 || input.days! > 60) throw new Error("Choose 1 to 60 days.");
    if (!["mild", "warm", "cold", "rainy"].includes(input.climate || "")) throw new Error("Choose a climate.");
  }
  if (input.id) validateIds([input.id]);
  const target = input.id ? doc(db, "users", uid, "styleCollections", input.id) : doc(collection(db, "users", uid, "styleCollections"));
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(target);
    if (input.id && !existing.exists()) throw new Error("This collection was removed. Return to your collections.");
  if (auth.currentUser?.uid !== uid) throw new Error("Your account changed. Please try again.");
  const previous = existing?.data();
  transaction.set(target, { name, kind: input.kind, itemIds, notes: input.notes?.trim() || "",
    destination: (input.destination || "").trim().slice(0, 120), startDate: input.kind === "trip" ? input.startDate : null,
    days: input.kind === "trip" ? input.days : null, climate: input.kind === "trip" ? input.climate : null,
    laundry: !!input.laundry, dresses: !!input.dresses,
    packedItemIds: (previous?.packedItemIds || []).filter((id: string) => itemIds.includes(id)),
    packedExtras: (previous?.packedExtras || []).filter((value: string) => ESSENTIALS.includes(value as any)),
    createdAt: previous?.createdAt || serverTimestamp(), updatedAt: serverTimestamp() });
  });
  return target.id;
}
export async function togglePacked(collectionId: string, itemId: string, packed: boolean, extra = false) {
  validateIds([collectionId]);
  if (extra && !ESSENTIALS.includes(itemId as any)) throw new Error("Unknown packing essential.");
  if (!extra) validateIds([itemId]);
  await updateDoc(doc(db, "users", currentUid(), "styleCollections", collectionId), {
    [extra ? "packedExtras" : "packedItemIds"]: packed ? arrayUnion(itemId) : arrayRemove(itemId), updatedAt: serverTimestamp(),
  });
}
export async function removeStudioRecord(kind: "styleCollections" | "wishlist", id: string) {
  validateIds([id]);
  await deleteDoc(doc(db, "users", currentUid(), kind, id));
}
export async function saveWish(input: { id?: string; name: string; category: string; color: string; priceCents: number; currency: string; expectedWears: number; url?: string; notes?: string }) {
  const uid = currentUid();
  if (!Number.isSafeInteger(input.priceCents) || input.priceCents < 0 || input.priceCents > 100000000) throw new Error("Check the price.");
  if (!["USD", "EUR", "GBP", "CAD"].includes(input.currency)) throw new Error("Choose a supported currency.");
  if (!Number.isInteger(input.expectedWears) || input.expectedWears < 1 || input.expectedWears > 1000) throw new Error("Estimate 1 to 1,000 wears.");
  if (input.url) { const url = new URL(input.url); if (!["https:", "http:"].includes(url.protocol)) throw new Error("Use an https website link."); }
  if ((input.url?.length || 0) > 2048 || (input.notes?.length || 0) > 1000) throw new Error("Shorten the link or notes.");
  const payload = { name: label(input.name, "an item name"), category: label(normalizeCategory(input.category), "a category"),
    color: label(input.color, "a color"), priceCents: input.priceCents, currency: input.currency,
    expectedWears: input.expectedWears, url: input.url?.trim() || "", notes: input.notes?.trim() || "", updatedAt: serverTimestamp() };
  const target = input.id ? doc(db, "users", uid, "wishlist", validateIds([input.id])[0]) : doc(collection(db, "users", uid, "wishlist"));
  await setDoc(target, { ...payload, ...(input.id ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
}

/** Stable IDs let a failed import be retried without creating a second wardrobe item. */
export async function saveImportedPhoto(id: string, uri: string, category: string, color: string) {
  validateIds([id]);
  const uid = currentUid();
  const categoryName = label(normalizeCategory(category), "a category");
  const colorName = label(color, "a color");
  const target = doc(db, "users", uid, "wardrobeItems", id);
  if ((await getDocFromServer(target)).exists()) return id;
  const imageRef = ref(storage, `users/${uid}/wardrobeItems/${id}/original.jpg`);
  const response = await fetch(uri);
  if (!response.ok) throw new Error("Couldn't read this photo. Select it again.");
  const blob = await response.blob();
  try {
    await uploadBytes(imageRef, blob, { contentType: "image/jpeg" });
    const imageUrl = await getDownloadURL(imageRef);
    if (auth.currentUser?.uid !== uid) throw new Error("Your account changed. Please try again.");
    await setDoc(target, { id, uid, category: categoryName, color: colorName, imageUrl, imageOrigin: "library", schemaVersion: 2,
      careStatus: "clean", status: "active", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return id;
  } catch (error) {
    let confirmed;
    try { confirmed = await getDocFromServer(target); }
    catch { throw new Error("Save couldn't be confirmed. Keep this import open and check your wardrobe before retrying."); }
    if (confirmed.exists()) return id;
    await deleteObject(imageRef).catch(() => {});
    throw error;
  } finally { (blob as Blob & { close?: () => void }).close?.(); }
}
