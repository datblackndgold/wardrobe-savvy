// src/hooks/useSuggestions.ts
// React hook to power the “Suggested Changes” panel.
//
// What this hook does:
// - Subscribes to the user's suggestions collection (live updates)
// - Filters out snoozed items, caps to max tips, and exposes UI-friendly items
// - Provides actions: refresh (recompute on-open), dismiss (snooze), clear (delete)
// - Optional Phase 2 weather support via a normalized forecast
// - Helper to perform the primary CTA (e.g., deep-link to OutfitSuggestions)
//
// Usage (Phase 1 – unused items only):
// const { suggestions, loading, error, refresh, dismiss, performPrimaryAction } = useSuggestions({
//   uid,
//   items: wardrobeItems,   // include lastWornAt/timesWorn/inFavorites when available
// });
//
// Usage (Phase 2 – with weather):
// const { suggestions, refresh } = useSuggestions({
//   uid,
//   items: wardrobeItems,
//   forecast: { rule: "cold", nextDays: 3, tempF: 38, tempC: 3, severity: "med" },
// });

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  limit as fsLimit,
} from "firebase/firestore";
import { db } from "../firebase.ts";
import type { WardrobeItem } from "../navigation/types.ts";
import { useSnackbar } from "../components/SnackbarProvider.tsx";

import {
  SuggestionDoc,
  SuggestionListItem,
  SUGGESTION_MAX_TIPS,
  isSnoozedNow,
  toListItem,
  DeepLinkReason,
} from "../types/suggestions.ts";

import {
  SimpleForecast,
  listActiveSuggestions,
  dismissSuggestion,
  clearSuggestion,
  refreshSuggestionsOnOpen,
} from "../utils/suggestions.ts";

/** Options for the hook. */
export interface UseSuggestionsOptions {
  /** Current user id. Required to read/write suggestions. */
  uid?: string | null;

  /** Current wardrobe items (Phase 1 relies on lastWornAt/timesWorn/inFavorites if present). */
  items?: WardrobeItem[];

  /** Normalized weather forecast (Phase 2). If provided, weather tips are considered on refresh. */
  forecast?: SimpleForecast | null;

  /** Maximum number of tips to expose to the UI (default: 5). */
  maxTips?: number;

  /** Automatically refresh (compute) on mount (default: true). */
  autoRefreshOnMount?: boolean;

  /** Live subscription to suggestions collection (default: true). */
  liveSubscribe?: boolean;
}

/** Return type of the hook. */
export interface UseSuggestionsResult {
  suggestions: SuggestionListItem[];
  loading: boolean;
  error: string | null;

  /** Recompute suggestions (Phase 1 + optional Phase 2) and update state. */
  refresh: () => Promise<void>;

  /** Snooze for N days (default 14). Removes from current list after write. */
  dismiss: (suggestionId: string, days?: number) => Promise<void>;

  /** Permanently delete a suggestion (after user acted on it). */
  clear: (suggestionId: string) => Promise<void>;

  /**
   * Perform the primary CTA for a suggestion.
   * - "show_outfits": deep-link to OutfitSuggestions (requires a navigation object).
   * - "archive"/"donate_remove": navigate to Wardrobe with a preselect payload (if your screen supports it).
   * - "add_to_rotation": show nudge (no-op persists); you can adjust this to fit your flow.
   */
  performPrimaryAction: (
    s: SuggestionListItem,
    navigation?: any // React Navigation object; kept as any to avoid app-wide type coupling
  ) => Promise<void>;

  /** Hard reload from Firestore (ignores local compute). */
  reloadFromServer: () => Promise<void>;

  /** Timestamp when suggestions were last updated. */
  lastUpdated: Date | null;
}

/** Main hook implementation. */
export function useSuggestions({
  uid,
  items = [],
  forecast = null,
  maxTips = SUGGESTION_MAX_TIPS,
  autoRefreshOnMount = true,
  liveSubscribe = true,
}: UseSuggestionsOptions): UseSuggestionsResult {
  const { showSnack } = useSnackbar();
  const [suggestions, setSuggestions] = useState<SuggestionListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(!!uid);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** Convert a live Firestore snapshot into our UI list (filter snoozed, cap to maxTips). */
  const mapSnapshotToActive = useCallback(
    (docs: SuggestionDoc[]) => {
      const now = new Date();
      return docs
        .filter((d) => !isSnoozedNow(d, now))
        .slice(0, maxTips)
        .map(toListItem);
    },
    [maxTips]
  );

  /** Hard reload from Firestore (no compute). */
  const reloadFromServer = useCallback(async () => {
    if (!uid) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const fresh = await listActiveSuggestions(uid, maxTips);
      if (!mountedRef.current) return;
      setSuggestions(fresh);
      setLastUpdated(new Date());
      setError(null);
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(e?.message || "Failed to load suggestions.");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [uid, maxTips]);

  /** Compute Phase 1 (+ Phase 2 if forecast present), persist new suggestions, then reload. */
  const refresh = useCallback(async () => {
    if (!uid) return;
    try {
      setLoading(true);
      await refreshSuggestionsOnOpen({
        uid,
        items,
        weather: forecast ?? null,
        maxTips,
      });
      if (!mountedRef.current) return;
      await reloadFromServer();
      setError(null);
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(e?.message || "Could not refresh suggestions.");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [uid, items, forecast, maxTips, reloadFromServer]);

  /** Snooze (“Dismiss”) for N days and update list locally. */
  const dismiss = useCallback(
    async (suggestionId: string, days?: number) => {
      if (!uid || !suggestionId) return;
      try {
        await dismissSuggestion(uid, suggestionId, days);
        setSuggestions((prev) => prev.filter((s) => s.id !== suggestionId));
        showSnack("Hidden for 14 days.");
      } catch (e: any) {
        showSnack(e?.message || "Failed to dismiss.");
      }
    },
    [uid, showSnack]
  );

  /** Permanently remove a suggestion and update list locally. */
  const clear = useCallback(
    async (suggestionId: string) => {
      if (!uid || !suggestionId) return;
      try {
        await clearSuggestion(uid, suggestionId);
        setSuggestions((prev) => prev.filter((s) => s.id !== suggestionId));
        showSnack("Suggestion removed.");
      } catch (e: any) {
        showSnack(e?.message || "Failed to remove.");
      }
    },
    [uid, showSnack]
  );

  /** Handle the primary CTA for a suggestion. */
  const performPrimaryAction = useCallback(
    async (s: SuggestionListItem, navigation?: any) => {
      switch (s.ctaAction) {
        case "show_outfits": {
          if (!navigation) {
            showSnack("Navigation unavailable.");
            return;
          }
          const reason: DeepLinkReason = s.type === "unused" ? "unused" : "weather";
          navigation.navigate("OutfitSuggestions", {
            seedItemIds: s.itemIds || [],
            reason,
          });
          break;
        }
        case "archive": {
          if (!navigation) {
            showSnack("Navigation unavailable.");
            return;
          }
          navigation.navigate("Wardrobe", {
            preselectItemIds: s.itemIds || [],
            mode: "bulkArchive",
          });
          break;
        }
        case "donate_remove": {
          if (!navigation) {
            showSnack("Navigation unavailable.");
            return;
          }
          navigation.navigate("Wardrobe", {
            preselectItemIds: s.itemIds || [],
            mode: "bulkRemove",
          });
          break;
        }
        case "add_to_rotation": {
          showSnack("Added to your short-term rotation. Wear it this week!");
          break;
        }
        default: {
          showSnack("Action not supported yet.");
          break;
        }
      }
    },
    [showSnack]
  );

  /** Live subscription to suggestions for instantaneous UI. */
  useEffect(() => {
    if (!uid || !liveSubscribe) {
      setLoading(false);
      return;
    }
    const colRef = collection(db, "users", uid, "suggestions");
    const qRef = query(colRef, orderBy("createdAt", "desc"), fsLimit(30));
    const unsub = onSnapshot(
      qRef,
      (snap) => {
        const docs: SuggestionDoc[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as any),
        }));
        const active = mapSnapshotToActive(docs);
        if (!mountedRef.current) return;
        setSuggestions(active);
        setLastUpdated(new Date());
        setError(null);
        setLoading(false);
      },
      (err) => {
        if (!mountedRef.current) return;
        setError(err?.message || "Failed to subscribe to suggestions.");
        setLoading(false);
      }
    );
    return () => unsub();
  }, [uid, liveSubscribe, mapSnapshotToActive]);

  /** Compute suggestions on mount (optional) to seed the collection. */
  useEffect(() => {
    if (!uid || !autoRefreshOnMount) {
      setLoading(false);
      return;
    }
    // Kick off an initial compute, but don't block if snapshot already feeding data
    refresh().catch(() => {
      /* handled in refresh */
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, autoRefreshOnMount]);

  return useMemo<UseSuggestionsResult>(
    () => ({
      suggestions,
      loading,
      error,
      refresh,
      dismiss,
      clear,
      performPrimaryAction,
      reloadFromServer,
      lastUpdated,
    }),
    [
      suggestions,
      loading,
      error,
      refresh,
      dismiss,
      clear,
      performPrimaryAction,
      reloadFromServer,
      lastUpdated,
    ]
  );
}

export default useSuggestions;
