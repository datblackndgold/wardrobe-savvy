// src/utils/calendar/calendarStore.ts
import { auth, db } from "../../firebase.ts";
import { localDateKey } from "../dateKey.ts";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  where,
  Timestamp,
} from "firebase/firestore";

export type CalendarSource = "tryon" | "suggestion" | "savedOutfit" | "manual";

export type CalendarItemSnapshot = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
};

export type OutfitCalendarEntry = {
  id: string;
  uid: string;
  dateKey: string; // YYYY-MM-DD
  startAt: Date;
  endAt?: Date | null;

  mood: string;
  note?: string;

  items: CalendarItemSnapshot[];

  // Optional deep links
  source: CalendarSource;
  tryOnId?: string | null;
  savedOutfitId?: string | null;

  // Optional composite image
  tryOnCompositeUrl?: string | null;

  // Reminder tracking
  reminderMinutes?: number | null;
  notificationId?: string | null;
};

export type CreateCalendarEntryInput = {
  startAt: Date;
  endAt?: Date | null;

  mood: string;
  note?: string;

  items: CalendarItemSnapshot[];

  source: CalendarSource;
  tryOnId?: string | null;
  savedOutfitId?: string | null;
  tryOnCompositeUrl?: string | null;

  reminderMinutes?: number | null;
  notificationId?: string | null;
};

function toDateKey(d: Date) {
  return localDateKey(d);
}

function assertUid() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in.");
  return uid;
}

export async function createOutfitCalendarEntry(input: CreateCalendarEntryInput) {
  const uid = assertUid();
  const dateKey = toDateKey(input.startAt);

  const ref = await addDoc(collection(db, "users", uid, "outfitCalendar"), {
    uid,
    createdAt: serverTimestamp(),
    dateKey,
    startAt: Timestamp.fromDate(input.startAt),
    endAt: input.endAt ? Timestamp.fromDate(input.endAt) : null,
    mood: input.mood || "neutral",
    note: input.note || "",
    items: input.items || [],
    source: input.source,
    tryOnId: input.tryOnId ?? null,
    savedOutfitId: input.savedOutfitId ?? null,
    tryOnCompositeUrl: input.tryOnCompositeUrl ?? null,
    reminderMinutes: input.reminderMinutes ?? null,
    notificationId: input.notificationId ?? null,
  });

  return ref.id;
}

export async function deleteOutfitCalendarEntry(entryId: string) {
  const uid = assertUid();
  await deleteDoc(doc(db, "users", uid, "outfitCalendar", entryId));
}

export async function fetchDayEntries(dateKey: string) {
  const uid = assertUid();
  const q = query(
    collection(db, "users", uid, "outfitCalendar"),
    where("dateKey", "==", dateKey),
    orderBy("startAt", "asc")
  );
  const snap = await getDocs(q);

  return snap.docs.map((d) => {
    const data = d.data() as any;
    return {
      id: d.id,
      uid: data.uid,
      dateKey: data.dateKey,
      startAt: data.startAt?.toDate?.() ?? new Date(),
      endAt: data.endAt?.toDate?.() ?? null,
      mood: data.mood ?? "neutral",
      note: data.note ?? "",
      items: data.items ?? [],
      source: data.source ?? "manual",
      tryOnId: data.tryOnId ?? null,
      savedOutfitId: data.savedOutfitId ?? null,
      tryOnCompositeUrl: data.tryOnCompositeUrl ?? null,
      reminderMinutes: data.reminderMinutes ?? null,
      notificationId: data.notificationId ?? null,
    } as OutfitCalendarEntry;
  });
}

export async function fetchMonthEntries(monthDate: Date) {
  const uid = assertUid();

  const start = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1, 0, 0, 0);
  const end = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1, 0, 0, 0);

  const q = query(
    collection(db, "users", uid, "outfitCalendar"),
    where("startAt", ">=", Timestamp.fromDate(start)),
    where("startAt", "<", Timestamp.fromDate(end)),
    orderBy("startAt", "asc")
  );

  const snap = await getDocs(q);

  const entries = snap.docs.map((d) => {
    const data = d.data() as any;
    return {
      id: d.id,
      uid: data.uid,
      dateKey: data.dateKey,
      startAt: data.startAt?.toDate?.() ?? new Date(),
      endAt: data.endAt?.toDate?.() ?? null,
      mood: data.mood ?? "neutral",
      note: data.note ?? "",
      items: data.items ?? [],
      source: data.source ?? "manual",
      tryOnId: data.tryOnId ?? null,
      savedOutfitId: data.savedOutfitId ?? null,
      tryOnCompositeUrl: data.tryOnCompositeUrl ?? null,
      reminderMinutes: data.reminderMinutes ?? null,
      notificationId: data.notificationId ?? null,
    } as OutfitCalendarEntry;
  });

  // Group counts by dateKey (for dots on calendar)
  const counts: Record<string, number> = {};
  for (const e of entries) counts[e.dateKey] = (counts[e.dateKey] || 0) + 1;

  return { entries, counts };
}
