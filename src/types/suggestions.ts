// src/types/suggestions.ts
// Central types & helpers for the “Suggested Changes” panel
// - Firestore document shape
// - Discriminated unions for suggestion kinds
// - UI mapping helpers (CTA labels, “why” text)
// - Type guards and small utilities
// - Optional Firestore converter

import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
  SnapshotOptions,
  Timestamp,
} from "firebase/firestore";
import { serverTimestamp } from "firebase/firestore";

/** The two sources of suggestions we support. */
export type SuggestionType = "unused" | "weather";

/** Primary action the CTA should trigger for this suggestion. */
export type SuggestionActionType =
  | "show_outfits"    // Deep-link to OutfitSuggestions with seed items
  | "archive"         // Bulk-select archive flow
  | "donate_remove"   // Bulk-remove/donate flow
  | "add_to_rotation" // Nudge to wear soon / mark “in rotation”
  | "dismiss";        // Local-only UI action (not persisted as “primary”)

/** Metadata attached to UNUSED suggestions. */
export interface UnusedSuggestionMeta {
  kind: "unused";
  daysUnused: number;            // e.g., 60, 90
  timesWorn?: number;            // total wears
  priority?: "low" | "med" | "high";
}

/** Metadata attached to WEATHER suggestions. */
export interface WeatherSuggestionMeta {
  kind: "weather";
  rule:
    | "cold"
    | "hot"
    | "rain"
    | "snow"
    | "wind"
    | "humid"
    | "mild";
  nextDays?: number;             // forecast window in days (e.g., 3–5)
  tempF?: number;                // representative temperature
  tempC?: number;
  severity?: "low" | "med" | "high";
}

/** Union of all meta shapes. */
export type SuggestionMeta = UnusedSuggestionMeta | WeatherSuggestionMeta;

/** Firestore document for a suggestion (users/{uid}/suggestions/{id}). */
export interface SuggestionDoc {
  /** Optional Firestore doc id (filled by fromFirestore). */
  id?: string;

  /** Discriminator for the suggestion source. */
  type: SuggestionType;

  /** Related wardrobe item IDs (empty for some weather tips). */
  itemIds: string[];

  /** Human-readable message shown to the user. */
  message: string;

  /** Primary CTA behavior. */
  action: SuggestionActionType;

  /** Optional explanation / debug info. */
  meta?: SuggestionMeta | Record<string, unknown>;

  /** Snooze-until timestamp; if in the future, this is hidden. */
  snoozedUntil?: Timestamp | null;

  /** Creation timestamp. */
  createdAt?: Timestamp;

  /** Optional “seen” flag for future analytics. */
  seen?: boolean;
}

/** Shape used when creating a suggestion (createdAt is automatic). */
export type SuggestionCreateInput = Omit<SuggestionDoc, "id" | "createdAt"> & {
  createdAt?: Timestamp;
};

/** Shape used when updating an existing suggestion. */
export type SuggestionUpdateInput = Partial<Omit<SuggestionDoc, "id">>;

/** Constant: default snooze period in days when user taps “Dismiss”. */
export const SUGGESTION_SNOOZE_DAYS = 14;

/** Constant: UI shows up to this many tips. */
export const SUGGESTION_MAX_TIPS = 5;

/** Guard: is a SuggestionMeta of type UnusedSuggestionMeta. */
export function isUnusedMeta(meta?: unknown): meta is UnusedSuggestionMeta {
  return !!meta && (meta as UnusedSuggestionMeta).kind === "unused";
}

/** Guard: is a SuggestionMeta of type WeatherSuggestionMeta. */
export function isWeatherMeta(meta?: unknown): meta is WeatherSuggestionMeta {
  return !!meta && (meta as WeatherSuggestionMeta).kind === "weather";
}

/** Guard: shallow structural check that an object looks like a SuggestionDoc. */
export function isSuggestionDoc(v: any): v is SuggestionDoc {
  return (
    v &&
    (v.type === "unused" || v.type === "weather") &&
    Array.isArray(v.itemIds) &&
    typeof v.message === "string" &&
    typeof v.action === "string"
  );
}

/** Build a short “why am I seeing this?” string for a suggestion. */
export function buildWhyText(s: SuggestionDoc): string {
  if (isUnusedMeta(s.meta)) {
    const days = s.meta.daysUnused;
    const worn = typeof s.meta.timesWorn === "number" ? s.meta.timesWorn : undefined;
    return worn !== undefined
      ? `These items haven’t been worn in ${days} days (worn ${worn}× total).`
      : `These items haven’t been worn in ${days} days.`;
  }
  if (isWeatherMeta(s.meta)) {
    const d = s.meta.nextDays ?? 3;
    const label =
      s.meta.rule === "cold" ? "colder"
      : s.meta.rule === "hot" ? "hotter"
      : s.meta.rule === "rain" ? "rainy"
      : s.meta.rule === "snow" ? "snowy"
      : s.meta.rule === "wind" ? "windy"
      : s.meta.rule === "humid" ? "humid"
      : "mild";
    return `The next ${d} day(s) look ${label} in your area.`;
  }
  // Fallback:
  return "Personalized based on your closet and conditions.";
}

/** Default CTA label mapping for an action. */
export function ctaLabelForAction(action: SuggestionActionType): string {
  switch (action) {
    case "show_outfits":
      return "Show outfits";
    case "archive":
      return "Archive";
    case "donate_remove":
      return "Donate / Remove";
    case "add_to_rotation":
      return "Add to rotation";
    case "dismiss":
      return "Dismiss";
    default:
      return "View";
  }
}

/** A light-weight UI item consumed by the panel list. */
export interface SuggestionListItem {
  id: string;
  type: SuggestionType;
  itemIds: string[];
  message: string;
  ctaLabel: string;
  ctaAction: SuggestionActionType;
  whyText?: string;
  snoozedUntil?: Date | null;
  createdAt?: Date | null;
  meta?: SuggestionMeta | Record<string, unknown>;
}

/** Map a Firestore doc to a UI-friendly list item. */
export function toListItem(s: SuggestionDoc): SuggestionListItem {
  return {
    id: s.id || "",
    type: s.type,
    itemIds: s.itemIds || [],
    message: s.message || "",
    ctaLabel: ctaLabelForAction(s.action),
    ctaAction: s.action,
    whyText: buildWhyText(s),
    snoozedUntil: s.snoozedUntil ? s.snoozedUntil.toDate() : null,
    createdAt: s.createdAt ? s.createdAt.toDate() : null,
    meta: s.meta,
  };
}

/** Compute a stable de-duplication key for a suggestion candidate. */
export function suggestionDedupeKey(s: Pick<SuggestionDoc, "type" | "itemIds" | "action" | "message">): string {
  const ids = (s.itemIds || []).slice().sort().join(",");
  return `${s.type}|${s.action}|${ids}|${s.message}`.toLowerCase();
}

/** Returns true if a suggestion is currently snoozed. */
export function isSnoozedNow(s: SuggestionDoc, now: Date = new Date()): boolean {
  if (!s.snoozedUntil) return false;
  const until = s.snoozedUntil.toDate();
  return until.getTime() > now.getTime();
}

/** Convenience helpers for building meta objects. */
export const makeUnusedMeta = (daysUnused: number, timesWorn?: number, priority: "low" | "med" | "high" = "low"): UnusedSuggestionMeta => ({
  kind: "unused",
  daysUnused,
  timesWorn,
  priority,
});
export const makeWeatherMeta = (
  rule: WeatherSuggestionMeta["rule"],
  nextDays = 3,
  severity: "low" | "med" | "high" = "low",
  tempF?: number,
  tempC?: number
): WeatherSuggestionMeta => ({
  kind: "weather",
  rule,
  nextDays,
  severity,
  tempF,
  tempC,
});

/* ---------------------------------------------
 * Optional: Firestore converter for suggestions
 * Usage:
 *   collection(db, "users", uid, "suggestions").withConverter(suggestionConverter)
 * --------------------------------------------- */
export const suggestionConverter: FirestoreDataConverter<SuggestionDoc> = {
  toFirestore(s: SuggestionCreateInput): DocumentData {
    const payload: DocumentData = {
      type: s.type,
      itemIds: Array.isArray(s.itemIds) ? s.itemIds : [],
      message: s.message ?? "",
      action: s.action,
      meta: s.meta ?? null,
      snoozedUntil: s.snoozedUntil ?? null,
      createdAt: s.createdAt ?? serverTimestamp(),
      seen: !!s.seen,
    };
    return payload;
  },
  fromFirestore(snapshot: QueryDocumentSnapshot, options: SnapshotOptions): SuggestionDoc {
    const data = snapshot.data(options) as any;
    const doc: SuggestionDoc = {
      id: snapshot.id,
      type: data.type,
      itemIds: Array.isArray(data.itemIds) ? data.itemIds : [],
      message: typeof data.message === "string" ? data.message : "",
      action: data.action,
      meta: data.meta ?? undefined,
      snoozedUntil: data.snoozedUntil ?? null,
      createdAt: data.createdAt ?? undefined,
      seen: !!data.seen,
    };
    return doc;
  },
};

/* ---------------------------------------------
 * Deep-linking params for “Show outfits” CTA
 * (Used by navigation when opening OutfitSuggestions)
 * --------------------------------------------- */
export type DeepLinkReason = "unused" | "weather";
export interface ShowOutfitsParams {
  seedItemIds: string[];
  reason: DeepLinkReason;
}
