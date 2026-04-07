// src/components/onboarding/QuestionCard.tsx
/**
 * Wardrobe Savvy — QuestionCard
 * -----------------------------
 * Renders a single onboarding question:
 *  - type: "single" (radio via Chip)
 *  - type: "multi"  (multi-select via Chip)
 *  - type: "chips"  (multi-select via Chip, same rendering as multi)
 *  - type: "slider" (min..max numeric with +/- controls & progress bar)
 *  - type: "shortText" (single-line text input with counter)
 *
 * Props:
 *  - question: Question
 *  - value: any (answers[question.id])
 *  - onChange: (nextValue) => void
 *  - onValidityChange?: (boolean) => void  (optional, fires when validity changes)
 *  - autofocus?: boolean (for text input)
 */

import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Platform,
  AccessibilityInfo,
} from "react-native";

import Chip from "./Chip";
import type { Question } from "../../types/onboarding";

/* --------------------------------- Tokens --------------------------------- */
/** Update to match your brand kit as needed */
const BRAND = {
  text: "#0F172A", // slate-900
  subtext: "rgba(15, 23, 42, 0.75)",
  primary: "#6B4EFF",
  hairline: "rgba(15, 23, 42, 0.12)",
  surface: "#FFFFFF",
  track: "rgba(15, 23, 42, 0.08)",
  disabled: "rgba(15, 23, 42, 0.35)",
};

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

export interface QuestionCardProps {
  question: Question;
  value: any;
  onChange: (value: any) => void;
  onValidityChange?: (isValid: boolean) => void;
  autofocus?: boolean;
}

/* -------------------------------- Helpers --------------------------------- */

function asArray<T = string>(v: any): T[] {
  if (Array.isArray(v)) return v as T[];
  if (v === undefined || v === null || v === "") return [];
  return [v as T];
}

function computeValidity(q: Question, value: any): boolean {
  if (!q.required) return true;
  switch (q.type) {
    case "single":
      return value !== undefined && value !== null && String(value).length > 0;
    case "multi":
    case "chips":
      return Array.isArray(value) && value.length > 0;
    case "slider":
      return typeof value === "number";
    case "shortText":
      return typeof value === "string" && value.trim().length > 0;
    default:
      return true;
  }
}

/* -------------------------------- Component ------------------------------- */

const QuestionCard = memo(function QuestionCard({
  question,
  value,
  onChange,
  onValidityChange,
  autofocus = false,
}: QuestionCardProps) {
  const [text, setText] = useState(
    typeof value === "string" ? value : ""
  );

  // keep local text state synced if parent value changes externally
  useEffect(() => {
    if (question.type === "shortText") {
      setText(typeof value === "string" ? value : "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, question.id]);

  // validity tracking
  const valid = useMemo(() => computeValidity(question, value), [question, value]);
  const prevValidRef = useRef<boolean>(valid);
  useEffect(() => {
    if (onValidityChange && prevValidRef.current !== valid) {
      onValidityChange(valid);
      prevValidRef.current = valid;
    }
  }, [valid, onValidityChange]);

  // content renderers
  const renderSingle = () => {
    const opts = question.options ?? [];
    const current = value;
    return (
      <View style={styles.chipWrap}>
        {opts.map((opt) => {
          const selected = current === opt;
          return (
            <Chip
              key={opt}
              label={opt}
              selected={!!selected}
              onPress={() => onChange(opt)}
              tone="primary"
              variant="outline"
              size="md"
              accessibilityHint={`Select ${opt}`}
              emphasizeSelected
              style={styles.chip}
            />
          );
        })}
      </View>
    );
  };

  const renderMulti = () => {
    const opts = question.options ?? [];
    const set = new Set(asArray(value));
    return (
      <View style={styles.chipWrap}>
        {opts.map((opt) => {
          const selected = set.has(opt);
          return (
            <Chip
              key={opt}
              label={opt}
              selected={selected}
              onPress={() => {
                const next = new Set(set);
                if (selected) next.delete(opt);
                else next.add(opt);
                onChange(Array.from(next));
              }}
              tone="primary"
              variant="outline"
              size="md"
              accessibilityHint={`${selected ? "Deselect" : "Select"} ${opt}`}
              style={styles.chip}
            />
          );
        })}
      </View>
    );
  };

  const renderChips = renderMulti; // same behavior as multi

  const renderSlider = () => {
    const min = Number.isFinite(question.min as number) ? (question.min as number) : 0;
    const max = Number.isFinite(question.max as number) ? (question.max as number) : 10;
    const v = typeof value === "number" ? value : min;
    const pct = Math.max(0, Math.min(1, (v - min) / Math.max(1, max - min)));

    const dec = () => onChange(Math.max(min, (typeof value === "number" ? value : min) - 1));
    const inc = () => onChange(Math.min(max, (typeof value === "number" ? value : min) + 1));

    return (
      <View accessible accessibilityRole="adjustable" accessibilityLabel={question.prompt}>
        <View style={styles.sliderRow}>
          <Pressable hitSlop={HIT} onPress={dec} style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}>
            <Text style={styles.stepperText}>–</Text>
          </Pressable>

          <View style={styles.sliderTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={[styles.sliderFill, { width: `${Math.round(pct * 100)}%` }]} />
          </View>

          <Pressable hitSlop={HIT} onPress={inc} style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}>
            <Text style={styles.stepperText}>+</Text>
          </Pressable>
        </View>

        <View style={styles.sliderMetaRow}>
          <Text style={styles.sliderBound}>{min}</Text>
          <Text style={styles.sliderValue} accessibilityLiveRegion="polite">
            {v}
          </Text>
          <Text style={styles.sliderBound}>{max}</Text>
        </View>

        <View style={styles.sliderHintRow}>
          <Text style={styles.hintText}>
            Tap – / + to adjust. Current: {v}
          </Text>
        </View>
      </View>
    );
  };

  const renderShortText = () => {
    const maxLen = 120;
    const remaining = maxLen - (text?.length ?? 0);
    return (
      <View>
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            onChange(t);
          }}
          autoFocus={autofocus}
          placeholder="Type your answer…"
          placeholderTextColor={BRAND.disabled}
          maxLength={maxLen}
          returnKeyType="done"
          onSubmitEditing={() => {
            // Small a11y nicety on iOS
            if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility?.("Answer recorded");
          }}
          style={styles.input}
          accessibilityLabel={question.prompt}
        />
        <View style={styles.counterRow}>
          <Text style={styles.counterText}>{remaining} left</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.card}>
      <Text style={styles.section}>{question.section}</Text>
      <Text style={styles.prompt}>{question.prompt}</Text>

      <View style={styles.content}>
        {question.type === "single" && renderSingle()}
        {question.type === "multi" && renderMulti()}
        {question.type === "chips" && renderChips()}
        {question.type === "slider" && renderSlider()}
        {question.type === "shortText" && renderShortText()}
      </View>

      {/* Required hint */}
      {question.required ? (
        <Text
          style={[styles.required, { opacity: valid ? 0 : 1 }]}
          accessibilityLiveRegion="polite"
        >
          Required
        </Text>
      ) : null}
    </View>
  );
});

export default QuestionCard;

/* ---------------------------------- Styles -------------------------------- */

const styles = StyleSheet.create({
  card: {
    backgroundColor: BRAND.surface,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  section: {
    fontSize: 12,
    color: BRAND.subtext,
    marginBottom: 6,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  prompt: {
    fontSize: 18,
    color: BRAND.text,
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
    marginBottom: 14,
    letterSpacing: 0.2,
  },
  content: {
    marginBottom: 8,
  },

  /* Chips */
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  chip: {
    marginRight: 8,
    marginBottom: 8,
  },

  /* Slider */
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 2,
  },
  stepperBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.hairline,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND.surface,
  },
  stepperText: {
    fontSize: 22,
    lineHeight: 24,
    color: BRAND.text,
    fontWeight: "700",
  },
  sliderTrack: {
    flex: 1,
    height: 10,
    borderRadius: 999,
    backgroundColor: BRAND.track,
    overflow: "hidden",
  },
  sliderFill: {
    height: "100%",
    backgroundColor: BRAND.primary,
  },
  sliderMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
    alignItems: "center",
  },
  sliderBound: {
    color: BRAND.subtext,
    fontSize: 13,
  },
  sliderValue: {
    fontSize: 16,
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
    color: BRAND.text,
  },
  sliderHintRow: {
    marginTop: 6,
  },
  hintText: {
    fontSize: 12,
    color: BRAND.subtext,
  },

  /* Text input */
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.hairline,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.select({ ios: 12, android: 10, default: 12 }),
    fontSize: 16,
    color: BRAND.text,
    backgroundColor: BRAND.surface,
  },
  counterRow: {
    marginTop: 6,
    alignItems: "flex-end",
  },
  counterText: {
    fontSize: 12,
    color: BRAND.subtext,
  },

  /* Meta */
  required: {
    marginTop: 2,
    fontSize: 12,
    color: "#DC2626", // red-600
  },
  pressed: {
    opacity: 0.85,
  },
});
