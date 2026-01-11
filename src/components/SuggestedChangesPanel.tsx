// src/components/SuggestedChangesPanel.tsx
// Collapsible “Suggested Changes” panel shown on Home/Wardrobe.
// - Phase 1: Unused-item tips based on lastWornAt / timesWorn / inFavorites
// - Phase 2: Optional weather-aware tips (pass `forecast` prop)
// - Persists suggestions to Firestore and respects 14-day snooze

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  LayoutAnimation,
  Platform,
  UIManager,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { useTheme } from "../context/ThemeContext.tsx";
import TipCard from "./TipCard.tsx";
import PrimaryButton from "./PrimaryButton.tsx";
import SecondaryButton from "./SecondaryButton.tsx";

import AsyncStorage from "../utils/storage.ts";
import { auth, db } from "../firebase.ts";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
  DocumentData,
} from "firebase/firestore";

import type { RootStackParamList, WardrobeItem } from "../navigation/types.ts";
import type { SuggestionListItem } from "../types/suggestions.ts";
import { SUGGESTION_MAX_TIPS } from "../types/suggestions.ts";
import { useSuggestions } from "../hooks/useSuggestions.ts";
import type { SimpleForecast } from "../utils/suggestions.ts";

// Enable LayoutAnimation on Android
if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {
    /* ignore */
  }
}

export interface SuggestedChangesPanelProps {
  uid?: string | null;
  items?: WardrobeItem[];
  forecast?: SimpleForecast | null;
  limit?: number;
  collapsedDefault?: boolean;
  testIDPrefix?: string;
}

const COLLAPSE_KEY = "ws_suggested_changes_collapsed";

const SuggestedChangesPanel: React.FC<SuggestedChangesPanelProps> = ({
  uid = auth.currentUser?.uid,
  items,
  forecast = null,
  limit = SUGGESTION_MAX_TIPS,
  collapsedDefault,
  testIDPrefix = "suggested-changes",
}) => {
  const t = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  // If parent didn't provide items, subscribe to wardrobe.
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const itemsSource = items ?? wardrobe;

  // Thumbnails lookup
  const itemLookup = useMemo<Record<string, WardrobeItem>>(() => {
    const map: Record<string, WardrobeItem> = {};
    for (const it of itemsSource) if (it?.id) map[it.id] = it;
    return map;
  }, [itemsSource]);

  // Collapsed state (persisted)
  const [collapsed, setCollapsed] = useState<boolean>(!!collapsedDefault);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (typeof collapsedDefault === "boolean") {
          setCollapsed(collapsedDefault);
          await AsyncStorage.setItem(COLLAPSE_KEY, String(collapsedDefault));
          return;
        }
        const raw = await AsyncStorage.getItem(COLLAPSE_KEY);
        if (!mounted) return;
        setCollapsed(raw === "true");
      } catch {
        if (!mounted) return;
        setCollapsed(!!collapsedDefault);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [collapsedDefault]);

  const persistCollapsed = useCallback(async (val: boolean) => {
    try {
      await AsyncStorage.setItem(COLLAPSE_KEY, String(val));
    } catch {
      /* ignore */
    }
  }, []);

  // Live wardrobe subscription if items not supplied
  // ✅ Updated to match your app’s actual wardrobe collection: "clothes" where uid == user uid
  useEffect(() => {
    if (items) return;
    if (!uid) {
      setWardrobe([]);
      return;
    }

    const qRef = query(
      collection(db, "clothes"),
      where("uid", "==", uid),
      orderBy("createdAt", "desc")
    );

    const unsub = onSnapshot(
      qRef,
      (snap) => {
        const arr: WardrobeItem[] = snap.docs.map((d) => {
          const data = d.data() as DocumentData;
          return {
            id: d.id,
            category: data.category ?? "unknown",
            color: data.color ?? "unknown",
            imageUrl: data.imageUrl || data.downloadUrl || data.photoUrl || "",
            lastWornAt: data.lastWornAt ?? null,
            timesWorn: data.timesWorn ?? 0,
            inFavorites: data.inFavorites ?? false,
          } as any;
        });
        setWardrobe(arr);
      },
      () => setWardrobe([])
    );

    return () => unsub();
  }, [uid, items]);

  // Suggestions hook
  const { suggestions, loading, error, refresh, dismiss, clear, performPrimaryAction, lastUpdated } =
    useSuggestions({
      uid: uid ?? undefined,
      items: itemsSource,
      forecast,
      maxTips: limit,
      autoRefreshOnMount: false,
      liveSubscribe: true,
    });

  // Kick off compute on first mount (best-effort)
  const firedOnce = useRef(false);
  useEffect(() => {
    if (!uid) return;
    if (firedOnce.current) return;
    firedOnce.current = true;
    refresh().catch(() => {});
  }, [uid, refresh]);

  const headerLine = useMemo(() => {
    const count = suggestions.length || 0;
    return count > 0 ? `Suggested Changes · ${count}` : "Suggested Changes";
  }, [suggestions.length]);

  const toggleCollapsed = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCollapsed((c) => {
      const next = !c;
      persistCollapsed(next);
      return next;
    });
  }, [persistCollapsed]);

  const onPrimary = useCallback(
    async (tip: SuggestionListItem) => {
      await performPrimaryAction(tip, navigation);
    },
    [performPrimaryAction, navigation]
  );

  const onDismiss = useCallback(
    async (id: string) => {
      await dismiss(id);
    },
    [dismiss]
  );

  const onClear = useCallback(
    async (id: string) => {
      await clear(id);
    },
    [clear]
  );

  const Info = ({ text }: { text: string }) => (
    <Text
      style={[
        t.textStyles.small,
        {
          color: t.colors.textSecondary,
          textAlign: "left",
          marginTop: t.spacing(1),
        },
      ]}
    >
      {text}
    </Text>
  );

  const cardBg =
    (t.colors as any).cardBackground ?? (t.colors as any).white ?? t.colors.background;

  return (
    <View
      style={[
        styles.container,
        {
          borderColor: withAlpha(t.colors.muted, 0.6),
          backgroundColor: cardBg,
        },
        (t as any)?.shadow?.card,
      ]}
      testID={`${testIDPrefix}-panel`}
      accessibilityLabel="Suggested Changes"
    >
      {/* Header */}
      <TouchableOpacity
        onPress={toggleCollapsed}
        activeOpacity={0.8}
        style={[
          styles.header,
          {
            paddingHorizontal: t.spacing(3),
            paddingVertical: t.spacing(2.25),
          },
        ]}
        testID={`${testIDPrefix}-header`}
        accessibilityRole="button"
      >
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <Ionicons
            name="sparkles-outline"
            size={18}
            color={t.colors.textPrimary}
            style={{ marginRight: 8 }}
          />
          <Text
            style={[
              t.textStyles.body,
              { color: t.colors.textPrimary, fontWeight: "800", flexShrink: 1 },
            ]}
            numberOfLines={1}
          >
            {headerLine}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {lastUpdated ? (
            <Text
              style={[
                t.textStyles.small,
                { color: t.colors.textSecondary, marginRight: 8 },
              ]}
              numberOfLines={1}
            >
              Updated {formatRelative(lastUpdated as any)}
            </Text>
          ) : null}

          <Ionicons
            name={collapsed ? "chevron-down" : "chevron-up"}
            size={18}
            color={t.colors.textPrimary}
          />
        </View>
      </TouchableOpacity>

      {/* Content */}
      {!collapsed && (
        <View
          style={{
            paddingHorizontal: t.spacing(3),
            paddingBottom: t.spacing(2.5),
          }}
        >
          {/* Top controls */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: t.spacing(1),
            }}
          >
            <SecondaryButton
              title={loading ? "Refreshing..." : "Refresh tips"}
              onPress={() => {
                if (loading) return;
                refresh();
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: withAlpha(t.colors.muted, 0.12),
                borderColor: withAlpha(t.colors.muted, 0.4),
                opacity: loading ? 0.7 : 1,
              }}
              textStyle={{ color: t.colors.textPrimary, fontWeight: "700" }}
            />
            {loading && (
              <ActivityIndicator size="small" color={t.colors.primary} />
            )}
          </View>

          {/* Error */}
          {!!error && <Info text={error} />}

          {/* Body list */}
          {suggestions.length === 0 && !loading ? (
            <Info text="No tips right now. Add more items or come back after you’ve logged a few outfits." />
          ) : (
            <FlatList
              data={suggestions}
              keyExtractor={(s) => s.id}
              renderItem={({ item }) => (
                <View style={{ marginTop: t.spacing(1.5) }}>
                  <TipCard
                    tip={item}
                    onPrimary={onPrimary}
                    onDismiss={onDismiss}
                    onClear={onClear}
                    itemLookup={itemLookup}
                    compact
                    testIDPrefix={`${testIDPrefix}-tip`}
                  />
                </View>
              )}
              scrollEnabled={false}
              showsVerticalScrollIndicator={false}
            />
          )}

          {/* Footer CTA */}
          <View style={{ marginTop: t.spacing(2) }}>
            <PrimaryButton
              title="See outfit ideas"
              onPress={() => navigation.navigate("OutfitSuggestions")}
            />
          </View>

          {/* Small print */}
          <Text
            style={[
              t.textStyles.small,
              {
                color: t.colors.textSecondary,
                marginTop: t.spacing(1),
                lineHeight: 16,
              },
            ]}
          >
            Tips may be based on unused items and, if enabled, local weather.
            Dismiss hides a tip for 14 days.
          </Text>
        </View>
      )}
    </View>
  );
};

export default SuggestedChangesPanel;

/* --------------------------------- Styles & Utils --------------------------------- */

function withAlpha(hexOrRgba: string, alpha: number): string {
  if (hexOrRgba.startsWith("rgba(") || hexOrRgba.startsWith("rgb(")) {
    const parts = hexOrRgba
      .replace(/rgba?\(/, "")
      .replace(")", "")
      .split(",")
      .map((s) => s.trim());
    const [r, g, b] = parts.slice(0, 3);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hexOrRgba);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatRelative(input: Date | number | { toDate?: () => Date }): string {
  const d =
    input instanceof Date
      ? input
      : typeof input === "number"
      ? new Date(input)
      : input?.toDate
      ? input.toDate()
      : new Date();

  const now = Date.now();
  const ts = d.getTime();
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));

  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 4) return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  return `${months} mo${months === 1 ? "" : "s"} ago`;
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
  },
});
