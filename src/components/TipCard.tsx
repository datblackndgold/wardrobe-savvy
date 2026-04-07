// src/components/TipCard.tsx
// Reusable card for a single “Suggested Changes” tip.
// - Shows message, optional item thumbnails, and a primary CTA
// - Includes a “Why am I seeing this?” toggle with explanation text
// - “Dismiss” button snoozes for 14 days (parent supplies the handler)
// - Optional “Remove” overflow action (parent supplies the handler)
//
// Expected types: SuggestionListItem from src/types/suggestions.ts
// Optional thumbnails: pass itemLookup (id -> WardrobeItem with imageUrl/category/color)

import React, { memo, useMemo, useState, useCallback } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext.tsx";
import type { SuggestionListItem } from "../types/suggestions.ts";
import type { WardrobeItem } from "../navigation/types.ts";
import PrimaryButton from "./PrimaryButton.tsx";
import SecondaryButton from "./SecondaryButton.tsx";

export interface TipCardProps {
  tip: SuggestionListItem;

  /** Called when the primary CTA is pressed. */
  onPrimary?: (tip: SuggestionListItem) => void | Promise<void>;

  /** Called when user taps "Dismiss" (snooze). Receives tip.id. */
  onDismiss?: (tipId: string) => void | Promise<void>;

  /** Called when user chooses "Remove" from overflow menu. Receives tip.id. */
  onClear?: (tipId: string) => void | Promise<void>;

  /** Optional thumbnails support. */
  itemLookup?: Record<string, WardrobeItem>;

  /** Render smaller paddings (e.g., inside a panel). */
  compact?: boolean;

  /** Test prefix for E2E selectors (applied to wrappers we control). */
  testIDPrefix?: string;
}

const MAX_THUMBNAILS = 3;

const TipCard: React.FC<TipCardProps> = memo(
  ({ tip, onPrimary, onDismiss, onClear, itemLookup, compact = false, testIDPrefix = "tip" }) => {
    const t = useTheme();
    const [showWhy, setShowWhy] = useState<boolean>(false);
    const [busyPrimary, setBusyPrimary] = useState<boolean>(false);
    const [busyDismiss, setBusyDismiss] = useState<boolean>(false);

    const accent = useMemo(() => {
      // Different subtle accents for different tip types
      if (tip.type === "weather") {
        return { bar: withAlpha(t.colors.info, 0.9), chipBg: withAlpha(t.colors.info, 0.14) };
      }
      // "unused" (default)
      return { bar: withAlpha(t.colors.warning, 0.9), chipBg: withAlpha(t.colors.warning, 0.16) };
    }, [tip.type, t.colors.info, t.colors.warning]);

    const thumbnails = useMemo(() => {
      if (!itemLookup || !tip.itemIds?.length) return [];
      const imgs: { uri: string; label: string; id: string }[] = [];
      for (const id of tip.itemIds.slice(0, MAX_THUMBNAILS)) {
        const w = itemLookup[id];
        if (w?.imageUrl) {
          const label = [capitalize(w.category), w.color].filter(Boolean).join(" • ");
          imgs.push({ uri: w.imageUrl, label, id });
        }
      }
      return imgs;
    }, [itemLookup, tip.itemIds]);

    const subtitle = useMemo(() => {
      const when = tip.createdAt ? formatRelative(tip.createdAt) : null;
      return when ? `Suggested ${when}` : undefined;
    }, [tip.createdAt]);

    const handlePrimary = useCallback(async () => {
      if (!onPrimary || busyPrimary) return;
      try {
        setBusyPrimary(true);
        await onPrimary(tip);
      } finally {
        setBusyPrimary(false);
      }
    }, [onPrimary, tip, busyPrimary]);

    const handleDismiss = useCallback(async () => {
      if (!onDismiss || !tip.id || busyDismiss) return;
      try {
        setBusyDismiss(true);
        await onDismiss(tip.id);
      } finally {
        setBusyDismiss(false);
      }
    }, [onDismiss, tip.id, busyDismiss]);

    const handleClear = useCallback(async () => {
      if (!onClear || !tip.id) return;
      Alert.alert(
        "Remove suggestion",
        "This will remove the tip permanently. Continue?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: async () => {
              try {
                await onClear(tip.id!);
              } catch {
                /* parent can surface error */
              }
            },
          },
        ]
      );
    }, [onClear, tip.id]);

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: t.colors.white,
            borderColor: withAlpha(t.colors.muted, 0.6),
            padding: compact ? t.spacing(2.5) : t.spacing(3),
          },
          t.shadow.card,
        ]}
        testID={`${testIDPrefix}-card-${tip.id}`}
        accessibilityRole="summary"
      >
        {/* Accent bar */}
        <View
          style={[
            styles.accentBar,
            { backgroundColor: accent.bar, borderTopLeftRadius: t.radius.md, borderBottomLeftRadius: t.radius.md },
          ]}
        />

        {/* Body */}
        <View style={{ flex: 1 }}>
          {/* Header row: icon + title + overflow */}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <TypeIcon type={tip.type} color={t.colors.textPrimary} />
              <Text
                style={[
                  t.textStyles.body,
                  { color: t.colors.textPrimary, fontWeight: "700", marginLeft: 8, flexShrink: 1 },
                ]}
                numberOfLines={2}
              >
                {tip.message}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleClear}
              accessibilityRole="button"
              accessibilityLabel="Remove suggestion"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              testID={`${testIDPrefix}-overflow-${tip.id}`}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={t.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Subtitle */}
          {subtitle ? (
            <Text
              style={[
                t.textStyles.small,
                { color: t.colors.textSecondary, marginTop: 2 },
              ]}
            >
              {subtitle}
            </Text>
          ) : null}

          {/* Thumbnails (optional) */}
          {thumbnails.length > 0 && (
            <View style={{ flexDirection: "row", marginTop: t.spacing(2) }}>
              {thumbnails.map((img) => (
                <Thumb key={img.id} uri={img.uri} label={img.label} />
              ))}
            </View>
          )}

          {/* Footer row: actions */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginTop: t.spacing(2.5),
              justifyContent: "space-between",
              gap: t.spacing(1.5),
            }}
          >
            <View style={{ flex: 1, opacity: busyPrimary ? 0.7 : 1 }}>
              <PrimaryButton
                title={tip.ctaLabel || (busyPrimary ? "Working..." : "View")}
                onPress={handlePrimary}
                style={{ flex: 1 }}
              />
            </View>

            <View style={{ opacity: busyDismiss ? 0.7 : 1 }}>
              <SecondaryButton
                title={busyDismiss ? "Dismissing..." : "Dismiss"}
                onPress={handleDismiss}
                style={{
                  backgroundColor: withAlpha(t.colors.muted, 0.12),
                  borderColor: withAlpha(t.colors.muted, 0.5),
                  paddingHorizontal: 12,
                }}
                textStyle={{ color: t.colors.textPrimary, fontWeight: "700" }}
              />
            </View>
          </View>

          {/* Why link */}
          <TouchableOpacity
            onPress={() => setShowWhy((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={showWhy ? "Hide explanation" : "Show explanation"}
            style={{ alignSelf: "flex-start", marginTop: t.spacing(2) }}
            testID={`${testIDPrefix}-why-${tip.id}`}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: accent.chipBg,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 999,
              }}
            >
              <Ionicons
                name={showWhy ? "chevron-down" : "help-circle-outline"}
                size={16}
                color={t.colors.textPrimary}
                style={{ marginRight: 6 }}
              />
              <Text style={[t.textStyles.small, { color: t.colors.textPrimary, fontWeight: "600" }]}>
                {showWhy ? "Hide" : "Why am I seeing this?"}
              </Text>
            </View>
          </TouchableOpacity>

          {showWhy && (
            <Text
              style={[
                t.textStyles.small,
                {
                  color: t.colors.textPrimary,
                  marginTop: t.spacing(1),
                  lineHeight: 18,
                },
              ]}
            >
              {tip.whyText || "Personalized based on your closet and conditions."}
            </Text>
          )}
        </View>
      </View>
    );
  }
);

export default TipCard;

/* ------------------------------------------------------------------------------------
 * Small Presentational Bits
 * ---------------------------------------------------------------------------------- */

const Thumb: React.FC<{ uri: string; label?: string }> = ({ uri, label }) => {
  const t = useTheme();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(false);

  return (
    <View style={{ marginRight: t.spacing(1.5) }}>
      <View
        style={{
          width: 72,
          height: 72,
          borderRadius: t.radius.sm,
          overflow: "hidden",
          backgroundColor: withAlpha(t.colors.muted, 0.2),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {err ? (
          <Ionicons name="image-outline" size={22} color={t.colors.textSecondary} />
        ) : (
          <>
            {loading && (
              <ActivityIndicator size="small" color={t.colors.textSecondary} />
            )}
            <Image
              source={{ uri }}
              style={{ width: "100%", height: "100%" }}
              onLoadEnd={() => setLoading(false)}
              onError={() => {
                setErr(true);
                setLoading(false);
              }}
            />
          </>
        )}
      </View>
      {!!label && (
        <Text
          numberOfLines={1}
          style={[
            t.textStyles.small, // fallback (no tiny in theme)
            {
              color: t.colors.textSecondary,
              marginTop: 4,
              width: 72,
              fontSize: 12,
            },
          ]}
        >
          {label}
        </Text>
      )}
    </View>
  );
};

const TypeIcon: React.FC<{ type: SuggestionListItem["type"]; color: string }> = ({
  type,
  color,
}) => {
  const name = type === "weather" ? "cloud-outline" : "time-outline";
  return <Ionicons name={name} size={18} color={color} />;
};

/* ------------------------------------------------------------------------------------
 * Utilities
 * ---------------------------------------------------------------------------------- */

function withAlpha(hexOrRgba: string, alpha: number): string {
  // Accept rgba() passthrough
  if (hexOrRgba.startsWith("rgba(") || hexOrRgba.startsWith("rgb(")) {
    const parts = hexOrRgba
      .replace(/rgba?\(/, "")
      .replace(")", "")
      .split(",")
      .map((s) => s.trim());
    const [r, g, b] = parts.slice(0, 3);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // Expect #RRGGBB
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hexOrRgba);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatRelative(d: Date): string {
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

function capitalize(s?: string) {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    position: "relative",
  },
  accentBar: {
    width: 5,
    marginRight: 10,
  },
});
