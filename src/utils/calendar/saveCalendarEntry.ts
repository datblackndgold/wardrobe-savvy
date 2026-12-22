// src/utils/calendar/saveCalendarEntry.ts
import { auth } from "../../firebase.ts";
import { localDateKey } from "../dateKey.ts";
import {
  outfitCalendarCollectionRef,
  type OutfitCalendarDoc,
  type TryOnItemSnapshot,
  type CalendarSource,
} from "../../firebase.ts";
import { addDoc, serverTimestamp, Timestamp } from "firebase/firestore";

export function toDateKey(d: Date) {
  return localDateKey(d);
}

export async function saveCalendarEntry(params: {
  startAt: Date;
  mood: string;
  note?: string;
  items: TryOnItemSnapshot[];
  tryOnCompositeUrl?: string | null;

  // smart linking
  source: CalendarSource;
  tryOnId?: string | null;
  savedOutfitId?: string | null;
}) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in.");

  const startAtTs = Timestamp.fromDate(params.startAt);

  const payload: OutfitCalendarDoc = {
    createdAt: serverTimestamp(),
    dateKey: toDateKey(params.startAt),
    startAt: startAtTs,
    mood: params.mood || "neutral",
    note: params.note || "",
    items: params.items || [],
    tryOnCompositeUrl: params.tryOnCompositeUrl ?? null,
    source: params.source,
    tryOnId: params.tryOnId ?? null,
    savedOutfitId: params.savedOutfitId ?? null,
    schemaVersion: 1,
  };

  const ref = await addDoc(outfitCalendarCollectionRef(uid), payload);
  return ref.id;
}
