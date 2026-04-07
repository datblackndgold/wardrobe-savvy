// src/components/onboarding/Chip.tsx
/**
 * Wardrobe Savvy — Chip
 * ---------------------
 * A11y-friendly, pressable "pill" used for single/multi-select answers.
 * - Variants: solid | outline | ghost
 * - Sizes:    sm | md | lg
 * - Tones:    primary | neutral | success | warning
 * - States:   selected, disabled, focus (Android ripple), press feedback
 *
 * Usage:
 *  <Chip
 *    label="Minimalist"
 *    selected={isSelected}
 *    onPress={() => toggle('Minimalist')}
 *  />
 */

import React, { memo, useMemo } from "react";
import {
  Pressable,
  Text,
  View,
  StyleSheet,
  ViewStyle,
  TextStyle,
  GestureResponderEvent,
  Platform,
} from "react-native";

type ChipSize = "sm" | "md" | "lg";
type ChipVariant = "solid" | "outline" | "ghost";
type ChipTone = "primary" | "neutral" | "success" | "warning";

export interface ChipProps {
  /** Main text shown inside the chip. */
  label: string;

  /** Whether the chip is currently selected (for multi/single selects). */
  selected?: boolean;

  /** Visual size. */
  size?: ChipSize;

  /** Visual style variant. */
  variant?: ChipVariant;

  /** Color tone (used by selected/solid border/text colors). */
  tone?: ChipTone;

  /** Disable interactions and dim visuals. */
  disabled?: boolean;

  /** Optional leading element (icon/avatar). */
  leading?: React.ReactNode;

  /** Optional trailing element (icon/check). */
  trailing?: React.ReactNode;

  /** Called on press. */
  onPress?: (e: GestureResponderEvent) => void;

  /** Called on long press. */
  onLongPress?: (e: GestureResponderEvent) => void;

  /** Test ID for e2e/unit tests. */
  testID?: string;

  /** Override chip container style. */
  style?: ViewStyle;

  /** Override label text style. */
  textStyle?: TextStyle;

  /** Accessibility label (falls back to label). */
  accessibilityLabel?: string;

  /** Accessibility hint (spoken by screen readers). */
  accessibilityHint?: string;

  /** If true, shows a stronger selected visual (useful in single-select). */
  emphasizeSelected?: boolean;
}

/* ------------------------------ Design Tokens ------------------------------ */
/** Update these to match your brand kit if desired. */
const BRAND = {
  // Base palette
  primary: "#6B4EFF", // accent (update to your brand primary)
  neutral: "#0F172A",
  success: "#0EA5E9", // teal/cyan works nicely with wardrobes
  warning: "#F59E0B",

  // Surfaces
  surface: "#FFFFFF",
  hairline: "rgba(15, 23, 42, 0.12)",
  mutedText: "rgba(15, 23, 42, 0.7)",

  // States
  disabledSurface: "rgba(0,0,0,0.04)",
  disabledText: "rgba(15, 23, 42, 0.35)",
};

const SIZE_MAP: Record<ChipSize, { padH: number; padV: number; radius: number; font: number; gap: number }> = {
  sm: { padH: 12, padV: 6, radius: 18, font: 13, gap: 6 },
  md: { padH: 14, padV: 8, radius: 20, font: 14, gap: 8 },
  lg: { padH: 16, padV: 10, radius: 22, font: 16, gap: 10 },
};

function toneColor(tone: ChipTone) {
  switch (tone) {
    case "primary": return BRAND.primary;
    case "success": return BRAND.success;
    case "warning": return BRAND.warning;
    default:        return BRAND.neutral;
  }
}

/* --------------------------------- Component -------------------------------- */

const Chip = memo(function Chip({
  label,
  selected = false,
  size = "md",
  variant = "outline",
  tone = "primary",
  disabled = false,
  leading,
  trailing,
  onPress,
  onLongPress,
  testID,
  style,
  textStyle,
  accessibilityLabel,
  accessibilityHint,
  emphasizeSelected = true,
}: ChipProps) {
  const s = SIZE_MAP[size];
  const accent = toneColor(tone);

  const { containerStyle, labelStyle } = useMemo(() => {
    const baseContainer: ViewStyle = {
      minHeight: 30,
      paddingHorizontal: s.padH,
      paddingVertical: s.padV,
      borderRadius: s.radius,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: BRAND.hairline,
      backgroundColor: BRAND.surface,
      opacity: disabled ? 0.6 : 1,
    };

    const baseLabel: TextStyle = {
      fontSize: s.font,
      includeFontPadding: false,
      textAlignVertical: "center",
      color: BRAND.mutedText,
    };

    if (variant === "solid") {
      baseContainer.backgroundColor = selected ? accent : BRAND.surface;
      baseContainer.borderColor = selected ? accent : BRAND.hairline;
      baseLabel.color = selected ? "#FFFFFF" : BRAND.neutral;
    }

    if (variant === "outline") {
      baseContainer.borderColor = selected ? accent : BRAND.hairline;
      baseLabel.color = selected ? accent : BRAND.neutral;
      if (selected && emphasizeSelected) {
        baseContainer.borderWidth = 2;
      }
    }

    if (variant === "ghost") {
      baseContainer.borderWidth = 0;
      baseContainer.backgroundColor = selected ? `${accent}1A` /* ~10% */ : BRAND.disabledSurface;
      baseLabel.color = selected ? accent : BRAND.neutral;
    }

    // Selected emphasis for non-solid variants
    if (selected && variant !== "solid" && emphasizeSelected) {
      // subtle elevation look
      baseContainer.shadowColor = "#000";
      baseContainer.shadowOpacity = Platform.OS === "ios" ? 0.12 : 0.18;
      baseContainer.shadowRadius = 6;
      baseContainer.shadowOffset = { width: 0, height: 2 };
      (baseContainer as any).elevation = 1;
    }

    // Disabled states polish
    if (disabled) {
      baseLabel.color = BRAND.disabledText;
      if (variant === "solid" && selected) {
        baseContainer.backgroundColor = "#C7C7C7";
        baseContainer.borderColor = "#C7C7C7";
        baseLabel.color = "#FFFFFF";
      }
    }

    return {
      containerStyle: baseContainer,
      labelStyle: baseLabel,
    };
  }, [s, accent, disabled, selected, variant, emphasizeSelected]);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      // Android ripple
      android_ripple={
        disabled
          ? undefined
          : { color: `${toneColor(tone)}22`, borderless: false }
      }
      onPress={disabled ? undefined : onPress}
      onLongPress={disabled ? undefined : onLongPress}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      style={({ pressed }) => [
        styles.row,
        containerStyle,
        { opacity: pressed && !disabled ? 0.9 : containerStyle.opacity },
        style,
      ]}
    >
      {/* Content row */}
      {leading ? <View style={{ marginRight: s.gap }}>{leading}</View> : null}

      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[styles.label, labelStyle, textStyle]}
      >
        {label}
      </Text>

      {/* Auto trailing checkmark if selected & none provided */}
      {selected && !trailing ? (
        <View style={{ marginLeft: s.gap }}>
          <CheckMark color={variant === "solid" && selected ? "#FFFFFF" : accent} />
        </View>
      ) : trailing ? (
        <View style={{ marginLeft: s.gap }}>{trailing}</View>
      ) : null}
    </Pressable>
  );
});

export default Chip;

/* --------------------------------- Helpers --------------------------------- */

/** Lightweight check icon (no extra deps). */
function CheckMark({ color = BRAND.primary, size = 14 }: { color?: string; size?: number }) {
  const stroke = Math.max(2, Math.floor(size * 0.15));
  // Simple ✓ using a rotated L path with borders
  return (
    <View
      style={{
        width: size,
        height: size,
        transform: [{ rotate: "45deg" }],
        borderBottomColor: color,
        borderRightColor: color,
        borderBottomWidth: stroke,
        borderRightWidth: stroke,
        borderTopWidth: 0,
        borderLeftWidth: 0,
      }}
    />
  );
}

/* ---------------------------------- Styles --------------------------------- */

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
  },
  label: {
    fontWeight: Platform.select({ ios: "600", android: "500", default: "600" }),
    letterSpacing: 0.2,
  },
});
