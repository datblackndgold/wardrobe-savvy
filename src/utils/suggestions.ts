// src/utils/suggestions.ts
// Runtime helpers for the “Suggested Changes” panel.
// Phase 1: Unused-item tips from Insights data.
// Phase 2: Weather-aware tips (optional input).
//
// What you get here:
// - listActiveSuggestions(uid): read, filter snoozed, map for UI
// - dismissSuggestion(uid, id, days): snooze for N days
// - clearSuggestion(uid, id): delete a suggestion
// - refreshSuggestionsOnOpen(opts): compute Phase 1 (+ optional Phase 2), de-dupe, persist, then return active tips
//
// Firestore layout (per spec):
// users/{uid}/suggestions/{autoId}: {
//   type: "unused" | "weather",
//   itemIds: string[],
//   message: string,
//   action: "show_outfits" | "archive" | "donate_remove" | "add_to_rotation" | "dismiss",
//   meta?: { ... } // see src/types/suggestions.ts
//   snoozedUntil?: Timestamp,
//   createdAt?: Timestamp,
//   seen?: boolean
// }

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  Timestamp,
  updateDoc,
  serverTimestamp,
  where,
  Firestore,
} from "firebase/firestore";
import { db } from "../firebase.ts";
import type { WardrobeItem } from "../navigation/types.ts";
import {
  SuggestionDoc,
  SuggestionCreateInput,
  SuggestionListItem,
  SuggestionType,
  SUGGESTION_MAX_TIPS,
  SUGGESTION_SNOOZE_DAYS,
  isSnoozedNow,
  makeUnusedMeta,
  makeWeatherMeta,
  suggestionDedupeKey,
  toListItem,
  DeepLinkReason,
} from "../types/suggestions.ts";

/* =====================================================================================
 * Types & Constants
 * ===================================================================================== */

// ✅ Define normalized rule as a simple union to avoid recursive type references.
export type NormalizedRule =
  | "cold"
  | "hot"
  | "rain"
  | "snow"
  | "wind"
  | "humid"
  | "mild";

export interface RefreshOnOpenOptions {
  uid: string;
  items: WardrobeItem[]; // should include lastWornAt, timesWorn, inFavorites when available
  maxTips?: number;      // default 5
  // Phase 2 — include to enable weather tips in this call
  weather?: SimpleForecast | null;
}

export interface SimpleForecast {
  // Allow either a free-form description or a normalized value.
  rule: string | NormalizedRule;
  nextDays?: number;      // e.g., 3
  tempF?: number;
  tempC?: number;
  severity?: "low" | "med" | "high";
}

const DEFAULT_UNUSED_DAYS_THRESHOLD = 90; // You can tune to 60–90 per spec
const DEFAULT_UNUSED_MAX_PER_BATCH = 4;   // generate up to N “unused” tips before mixing weather
const DEFAULT_WEATHER_MAX_PER_BATCH = 2;  // cap weather tips so we still leave room for unused

// A heuristic “value” weight per category to prioritize meaningful suggestions
const CATEGORY_VALUE_WEIGHT: Record<string, number> = {
  coat: 9,
  jacket: 9,
  blazer: 8,
  boots: 8,
  shoes: 7,
  denim: 7,
  dress: 7,
  sweater: 6,
  pants: 6,
  skirt: 5,
  shirt: 5,
  tee: 4,
  hoodie: 4,
  short: 3,
  hat: 2,
  belt: 2,
  accessory: 1,
};

/* =====================================================================================
 * Public API — CRUD-ish helpers for the panel
 * ===================================================================================== */

/** Read non-snoozed suggestions for a user, sorted newest first, capped to UI max. */
export async function listActiveSuggestions(
  uid: string,
  max: number = SUGGESTION_MAX_TIPS
): Promise<SuggestionListItem[]> {
  const colRef = collection(db, "users", uid, "suggestions");
  // We fetch a reasonable window and filter snoozed client-side to keep query simple.
  const qRef = query(colRef, orderBy("createdAt", "desc"), fsLimit(30));
  const snap = await getDocs(qRef);

  const now = new Date();
  const docs: SuggestionDoc[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  const active = docs.filter((d) => !isSnoozedNow(d, now)).slice(0, max);
  return active.map(toListItem);
}

/** Snooze a suggestion for N days (default 14) — used by “Dismiss”. */
export async function dismissSuggestion(
  uid: string,
  suggestionId: string,
  days: number = SUGGESTION_SNOOZE_DAYS
): Promise<void> {
  const until = Timestamp.fromDate(addDays(new Date(), days));
  const ref = doc(db, "users", uid, "suggestions", suggestionId);
  await updateDoc(ref, { snoozedUntil: until, seen: true } as any);
}

/** Permanently remove a suggestion (e.g., after finishing an action). */
export async function clearSuggestion(uid: string, suggestionId: string): Promise<void> {
  const ref = doc(db, "users", uid, "suggestions", suggestionId);
  await deleteDoc(ref);
}

/**
 * Compute & persist suggestions on app open (Phase 1 + optional Phase 2),
 * respecting de-duplication and snoozed items. Returns the *active* list for the panel.
 */
export async function refreshSuggestionsOnOpen(
  opts: RefreshOnOpenOptions
): Promise<SuggestionListItem[]> {
  const { uid, items, maxTips = SUGGESTION_MAX_TIPS, weather } = opts;

  // 1) Load existing suggestions (to de-dupe / respect snooze)
  const existing = await fetchAllSuggestions(uid);

  // 2) Build candidates
  const unusedCands = buildUnusedCandidates(items, {
    max: DEFAULT_UNUSED_MAX_PER_BATCH,
    thresholdDays: DEFAULT_UNUSED_DAYS_THRESHOLD,
  });

  const weatherCands = weather
    ? buildWeatherCandidates(weather, {
        max: DEFAULT_WEATHER_MAX_PER_BATCH,
      })
    : [];

  // Merge & de-dupe (prefer fresh “unused” first, then weather)
  const merged = dedupeByKey([...unusedCands, ...weatherCands], existing);

  // 3) Persist any NEW suggestions (ignore those already present or snoozed)
  await persistNewSuggestions(uid, merged.newToCreate);

  // 4) Return active list for UI
  return listActiveSuggestions(uid, maxTips);
}

/* =====================================================================================
 * Candidate Builders
 * ===================================================================================== */

/** Build "unused items" suggestions from wardrobe items. */
export function buildUnusedCandidates(
  items: WardrobeItem[],
  opts?: { thresholdDays?: number; max?: number }
): SuggestionCreateInput[] {
  const threshold = opts?.thresholdDays ?? DEFAULT_UNUSED_DAYS_THRESHOLD;
  const max = Math.max(0, opts?.max ?? DEFAULT_UNUSED_MAX_PER_BATCH);

  const now = new Date();

  // Normalize + score by "value" and recency
  const enrich = items
    .map((it) => {
      const last = coerceToDate(it as any, "lastWornAt");
      const times = numberOr(it as any, "timesWorn", 0);
      const inFav = booleanOr(it as any, "inFavorites", false);
      const daysSince = last ? daysBetween(last, now) : Infinity;

      return {
        id: it.id,
        category: (it.category || "").toLowerCase(),
        color: it.color || "",
        lastWornDays: daysSince,
        timesWorn: times,
        inFavorites: inFav,
        value: CATEGORY_VALUE_WEIGHT[(it.category || "").toLowerCase()] ?? 3,
      };
    })
    // Only candidates last worn beyond threshold
    .filter((x) => x.lastWornDays >= threshold);

  // Sort: highest value first, then longest unused, then lowest timesWorn (to surface neglected pieces)
  enrich.sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    if (b.lastWornDays !== a.lastWornDays) return b.lastWornDays - a.lastWornDays;
    return a.timesWorn - b.timesWorn;
  });

  // Produce up to `max` tips (one per item) to keep messages specific and actionable
  const out: SuggestionCreateInput[] = [];
  for (const e of enrich.slice(0, max)) {
    if (!e.id) continue;

    // Prefer “Show outfits” to help user try combinations; archive remains a secondary option in UI.
    const message = e.inFavorites
      ? `This favorite hasn’t been worn in ${e.lastWornDays} days — try pairing it in new outfits.`
      : `Haven’t worn this in ${e.lastWornDays} days — try it in new outfits or archive it.`;

    const priority: "low" | "med" | "high" =
      e.value >= 8 ? "high" : e.value >= 5 ? "med" : "low";

    const meta = makeUnusedMeta(e.lastWornDays, e.timesWorn, priority);

    out.push({
      type: "unused",
      itemIds: [e.id],
      message,
      action: "show_outfits",
      meta,
      snoozedUntil: null,
      // Cast serverTimestamp() to Timestamp to satisfy your strict typing.
      createdAt: serverTimestamp() as unknown as Timestamp,
      seen: false,
    });
  }

  return out;
}

/** Normalize an external weather description into our rules. */
function normalizeRule(rule: string | NormalizedRule): NormalizedRule {
  return _normalizeRuleInner(String(rule || "").toLowerCase());
}
function _normalizeRuleInner(s: string): NormalizedRule {
  if (s.includes("snow")) return "snow";
  if (s.includes("rain") || s.includes("drizzle") || s.includes("storm") || s.includes("thunder"))
    return "rain";
  if (s.includes("wind")) return "wind";
  if (s.includes("humid")) return "humid";
  if (s.includes("cold") || s.includes("chill") || s.includes("freez")) return "cold";
  if (s.includes("hot") || s.includes("heat")) return "hot";
  return "mild";
}

/** Build weather tips (Phase 2). */
export function buildWeatherCandidates(
  forecast: SimpleForecast,
  opts?: { max?: number }
): SuggestionCreateInput[] {
  const max = Math.max(0, opts?.max ?? DEFAULT_WEATHER_MAX_PER_BATCH);

  const rule = normalizeRule(forecast.rule);
  const nextDays = forecast.nextDays ?? 3;
  const tempF = forecast.tempF;
  const tempC = forecast.tempC;
  const severity = forecast.severity ?? inferSeverity(rule, tempF);

  const message = weatherMessage(rule, nextDays, tempF, tempC, severity);
  const meta = makeWeatherMeta(rule, nextDays, severity, tempF, tempC);

  // Use “add_to_rotation” when nudge is generic; “show_outfits” encourages building a plan
  const action =
    rule === "rain" || rule === "snow" || severity !== "low" ? "show_outfits" : "add_to_rotation";

  // Weather tips typically have no specific itemIds (we’ll deep-link with filters).
  const tip: SuggestionCreateInput = {
    type: "weather",
    itemIds: [],
    message,
    action,
    meta,
    snoozedUntil: null,
    createdAt: serverTimestamp() as unknown as Timestamp,
    seen: false,
  };

  return max > 0 ? [tip].slice(0, max) : [];
}

/* =====================================================================================
 * De-duping & Persistence
 * ===================================================================================== */

function dedupeByKey(
  candidates: SuggestionCreateInput[],
  existing: SuggestionDoc[]
): { newToCreate: SuggestionCreateInput[] } {
  const existingKeys = new Set(
    existing.map((e) => suggestionDedupeKey(pickForKey(e))).filter(Boolean)
  );

  const out: SuggestionCreateInput[] = [];
  for (const c of candidates) {
    const key = suggestionDedupeKey(pickForKey(c));
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      out.push(c);
    }
  }
  return { newToCreate: out };
}

async function persistNewSuggestions(uid: string, toCreate: SuggestionCreateInput[]) {
  if (!toCreate.length) return;
  const colRef = collection(db, "users", uid, "suggestions");
  // Fire-and-forget sequentially to keep writes predictable
  for (const s of toCreate) {
    await addDoc(colRef, s as any);
  }
}

async function fetchAllSuggestions(uid: string): Promise<SuggestionDoc[]> {
  const colRef = collection(db, "users", uid, "suggestions");
  const qRef = query(colRef, orderBy("createdAt", "desc"), fsLimit(50));
  const snap = await getDocs(qRef);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
}

/* =====================================================================================
 * Utilities
 * ===================================================================================== */

function pickForKey(s: Pick<SuggestionDoc, "type" | "itemIds" | "action" | "message">) {
  return {
    type: s.type,
    itemIds: Array.isArray(s.itemIds) ? s.itemIds : [],
    action: s.action,
    message: s.message || "",
  };
}

function daysBetween(a: Date, b: Date): number {
  const ms = Math.abs(b.getTime() - a.getTime());
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function coerceToDate(obj: any, key: string): Date | null {
  const v = obj?.[key];
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v?.toDate === "function") return v.toDate(); // Firestore Timestamp
  if (typeof v === "number") return new Date(v);
  if (typeof v === "string") {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function numberOr(obj: any, key: string, fallback = 0): number {
  const v = obj?.[key];
  return typeof v === "number" && isFinite(v) ? v : fallback;
}

function booleanOr(obj: any, key: string, fallback = false): boolean {
  const v = obj?.[key];
  return typeof v === "boolean" ? v : fallback;
}

function inferSeverity(
  rule: NormalizedRule,
  tempF?: number
): "low" | "med" | "high" {
  if (rule === "cold") {
    if (typeof tempF === "number" && tempF <= 25) return "high";
    if (typeof tempF === "number" && tempF <= 40) return "med";
    return "low";
  }
  if (rule === "hot") {
    if (typeof tempF === "number" && tempF >= 95) return "high";
    if (typeof tempF === "number" && tempF >= 85) return "med";
    return "low";
  }
  if (rule === "rain" || rule === "snow" || rule === "wind" || rule === "humid") {
    return "med";
  }
  return "low";
}

function weatherMessage(
  rule: NormalizedRule,
  nextDays: number,
  tempF?: number,
  tempC?: number,
  severity: "low" | "med" | "high" = "low"
): string {
  const span = nextDays === 1 ? "day" : "days";
  const tempStr =
    typeof tempF === "number" && typeof tempC === "number"
      ? ` (~${Math.round(tempF)}°F / ${Math.round(tempC)}°C)`
      : "";

  switch (rule) {
    case "cold":
      return `Cold ${span} ahead${tempStr}: add layers to favorites (coats, sweaters, thermals).`;
    case "hot":
      return `Hot ${span} ahead${tempStr}: favor breathable fabrics and lighter colors.`;
    case "rain":
      return `Rainy ${span} ahead: surface waterproof layers and shoes; plan outfits now.`;
    case "snow":
      return `Snowy ${span} ahead: warm outerwear and boots up top; consider base layers.`;
    case "wind":
      return `Windy ${span} ahead: windbreakers and snug layers recommended.`;
    case "humid":
      return `Humid ${span} ahead: prioritize airy fits and moisture-wicking pieces.`;
    default:
      return `Mild ${span} ahead${tempStr}: rotate underused items into your looks.`;
  }
}

/* =====================================================================================
 * Deep-link helpers (optional)
 * ===================================================================================== */

/**
 * Create navigation params for “Show outfits” when a suggestion is tapped.
 * Typically called from the panel button:
 *
 * navigation.navigate("OutfitSuggestions", buildShowOutfitsParams(s))
 */
export function buildShowOutfitsParams(
  s: SuggestionDoc
): { screen: string; params: { seedItemIds: string[]; reason: DeepLinkReason } } {
  const reason: DeepLinkReason = s.type === "unused" ? "unused" : "weather";
  return {
    screen: "OutfitSuggestions",
    params: { seedItemIds: s.itemIds ?? [], reason },
  };
}

/* =====================================================================================
 * Example: trivial nightly job (pseudo — call from an on-open effect or Cloud Function)
 * ===================================================================================== */
// NOTE: This is a simple wrapper you can call whenever you want to recompute.
// For a Cloud Function, pass wardrobe items + normalized forecast to this module and reuse logic.
export async function recomputeSuggestionsNow(
  uid: string,
  items: WardrobeItem[],
  forecast?: SimpleForecast | null
): Promise<SuggestionListItem[]> {
  return refreshSuggestionsOnOpen({ uid, items, weather: forecast ?? null });
}
