// src/components/onboarding/ProgressHeader.tsx
/**
 * Wardrobe Savvy — ProgressHeader
 * --------------------------------
 * A SafeArea-aware onboarding header with:
 *  - Back button (optional)
 *  - "Step X of Y" with optional percentage
 *  - Animated progress bar
 *  - Skip action (optional, right-aligned)
 *
 * Usage:
 *  <ProgressHeader
 *    stepIndex={step}         // 0-based
 *    total={23}
 *    onBack={() => navigation.goBack()}
 *    onSkip={() => navigation.replace('Main')}
 *    showPercent
 *  />
 */

import React, { memo, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  Easing,
  Platform,
  SafeAreaView,
} from "react-native";

export interface ProgressHeaderProps {
  /** 0-based index of the current step (e.g., 0..22) */
  stepIndex: number;
  /** Total number of steps (default 23) */
  total?: number;

  /** Called when the back button is pressed (hidden if not provided) */
  onBack?: () => void;

  /** Called when the skip label is pressed (hidden if not provided) */
  onSkip?: () => void;

  /** Show "NN%" next to step text (default: false) */
  showPercent?: boolean;

  /** Optional title above the step text */
  title?: string;

  /** Make the bar thicker (default: false) */
  thickBar?: boolean;

  /** Provide a test ID for e2e */
  testID?: string;
}

/* ------------------------------ Brand Tokens ------------------------------ */
/** Tweak these to match your brand kit */
const BRAND = {
  text: "#0F172A", // slate-900
  subtext: "rgba(15, 23, 42, 0.65)",
  primary: "#6B4EFF", // your accent
  track: "rgba(15, 23, 42, 0.08)",
  hairline: "rgba(15, 23, 42, 0.10)",
  surface: "#FFFFFF",
};

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

/* -------------------------------- Component ------------------------------- */

const ProgressHeader = memo(function ProgressHeader({
  stepIndex,
  total = 23,
  onBack,
  onSkip,
  showPercent = false,
  title,
  thickBar = false,
  testID,
}: ProgressHeaderProps) {
  const clampedIndex = Math.max(0, Math.min(stepIndex, Math.max(0, total - 1)));
  const progress = total <= 0 ? 0 : (clampedIndex + 1) / total;

  // Animated progress value
  const anim = useRef(new Animated.Value(progress)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: progress,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [progress, anim]);

  // Interpolations
  const widthStyle = {
    width: anim.interpolate({
      inputRange: [0, 1],
      outputRange: ["0%", "100%"],
      extrapolate: "clamp",
    }),
  };

  const stepText = useMemo(() => {
    const current = Math.min(clampedIndex + 1, total);
    return `Step ${current} of ${total}`;
  }, [clampedIndex, total]);

  const percentText = useMemo(() => {
    const pct = Math.round(progress * 100);
    return `${pct}%`;
  }, [progress]);

  return (
    <SafeAreaView style={styles.safe} testID={testID}>
      <View style={styles.container}>
        {/* Left: Back */}
        <View style={styles.side}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={HIT}
              onPress={onBack}
              style={({ pressed }) => [
                styles.backBtn,
                pressed && styles.pressed,
              ]}
              android_ripple={{ color: `${BRAND.text}12`, borderless: true }}
            >
              <BackIcon />
              <Text style={styles.backText}>Back</Text>
            </Pressable>
          ) : (
            <View style={styles.sideSpacer} />
          )}
        </View>

        {/* Center: Title + Step/Percent */}
        <View style={styles.center}>
          {title ? (
            <Text
              accessibilityRole="header"
              style={styles.title}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {title}
            </Text>
          ) : null}

          <View style={styles.stepRow}>
            <Text style={styles.stepText} numberOfLines={1} ellipsizeMode="clip">
              {stepText}
            </Text>
            {showPercent ? (
              <Text style={styles.percentText}>&nbsp;•&nbsp;{percentText}</Text>
            ) : null}
          </View>

          {/* Progress bar */}
          <View
            style={[
              styles.track,
              thickBar ? styles.trackThick : styles.trackThin,
            ]}
            accessibilityRole="progressbar"
            accessibilityValue={{ now: Math.round(progress * 100), min: 0, max: 100 }}
            accessibilityLabel="Progress"
          >
            <Animated.View
              style={[
                styles.fill,
                thickBar ? styles.fillThick : styles.fillThin,
                widthStyle,
              ]}
            />
          </View>
        </View>

        {/* Right: Skip */}
        <View style={[styles.side, { alignItems: "flex-end" }]}>
          {onSkip ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip"
              hitSlop={HIT}
              onPress={onSkip}
              style={({ pressed }) => [
                styles.skipBtn,
                pressed && styles.pressed,
              ]}
              android_ripple={{ color: `${BRAND.text}12`, borderless: true }}
            >
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          ) : (
            <View style={styles.sideSpacer} />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
});

export default ProgressHeader;

/* --------------------------------- Icons ---------------------------------- */

function BackIcon({ size = 18, color = BRAND.text }: { size?: number; color?: string }) {
  // Simple chevron left using borders (no extra deps)
  const stroke = Math.max(2, Math.floor(size * 0.15));
  const dim = size + 2;
  return (
    <View
      style={{
        width: dim,
        height: dim,
        transform: [{ rotate: "45deg" }],
        borderLeftWidth: stroke,
        borderBottomWidth: stroke,
        borderLeftColor: color,
        borderBottomColor: color,
        marginRight: 6,
      }}
    />
  );
}

/* ---------------------------------- Styles -------------------------------- */

const styles = StyleSheet.create({
  safe: {
    backgroundColor: BRAND.surface,
  },
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 8,
    paddingTop: Platform.select({ ios: 6, android: 8, default: 8 }),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BRAND.hairline,
    backgroundColor: BRAND.surface,
  },
  side: {
    width: 88, // space for back/skip
    justifyContent: "center",
  },
  sideSpacer: {
    width: 1,
    height: 1,
  },
  center: {
    flex: 1,
    paddingHorizontal: 8,
    alignItems: "center",
  },

  // Buttons
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 999,
  },
  backText: {
    fontSize: 15,
    fontWeight: Platform.select({ ios: "600", android: "600", default: "600" }),
    color: BRAND.text,
    letterSpacing: 0.2,
  },
  skipBtn: {
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 999,
  },
  skipText: {
    fontSize: 15,
    fontWeight: Platform.select({ ios: "600", android: "600", default: "600" }),
    color: BRAND.subtext,
    letterSpacing: 0.2,
  },
  pressed: {
    opacity: 0.85,
  },

  // Titles + copy
  title: {
    fontSize: 16,
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
    color: BRAND.text,
    marginBottom: 4,
    letterSpacing: 0.2,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 8,
  },
  stepText: {
    fontSize: 14,
    color: BRAND.subtext,
  },
  percentText: {
    fontSize: 14,
    color: BRAND.subtext,
  },

  // Bar
  track: {
    width: "100%",
    backgroundColor: BRAND.track,
    borderRadius: 999,
    overflow: "hidden",
  },
  trackThin: {
    height: 6,
  },
  trackThick: {
    height: 10,
  },
  fill: {
    backgroundColor: BRAND.primary,
    height: "100%",
    borderRadius: 999,
  },
  fillThin: {
    // thin inherits height from track
  },
  fillThick: {
    // thick inherits height from track
  },
});
