// src/screens/Onboarding/components/NumberField.tsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from "react-native";

type Props = {
  value?: number | null;                 // external value (can be undefined/null)
  onChange: (n: number | null) => void;  // emits on every keystroke; null when empty/invalid-in-progress
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  prefix?: string;   // e.g. "$"
  suffix?: string;   // e.g. "hrs"
  placeholder?: string;
  disabled?: boolean;
};

const BRAND = {
  text: "#0f172a",
  subtext: "#64748b",
  border: "#e2e8f0",
  bg: "#ffffff",
  chip: "#f1f5f9",
};

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

function clamp(n: number | null, lo = -Infinity, hi = Infinity) {
  if (n == null) return null;
  if (n < lo) return lo;
  if (n > hi) return hi;
  return n;
}

function sanitize(raw: string) {
  // allow digits and a single decimal point
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const parts = cleaned.split(".");
  if (parts.length > 2) {
    return parts[0] + "." + parts.slice(1).join("");
  }
  return cleaned;
}

function toNumberOrNull(s: string): number | null {
  if (s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export default function NumberField({
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  step = 1,
  label,
  prefix,
  suffix,
  placeholder = "",
  disabled,
}: Props) {
  const [text, setText] = useState<string>(value == null ? "" : String(value));
  const editingRef = useRef(false);

  // keep text in sync with external value ONLY when not editing
  useEffect(() => {
    if (editingRef.current) return;
    const s = value == null ? "" : String(value);
    if (s !== text) setText(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const parsed = useMemo(() => {
    return clamp(toNumberOrNull(text), min, max);
  }, [text, min, max]);

  const commit = (raw: string) => {
    const n = clamp(toNumberOrNull(sanitize(raw)), min, max);
    onChange(n);
  };

  const onChangeText = (raw: string) => {
    editingRef.current = true;
    const cleaned = sanitize(raw);
    setText(cleaned);
    // live update so "Next" can enable as soon as it's valid
    const n = clamp(toNumberOrNull(cleaned), min, max);
    onChange(n);
  };

  const onEndEditing = () => {
    editingRef.current = false;
    commit(text);
  };

  const useCurrentNumber = (): number => {
    // use what's in the field if possible; else fall back to external, else 0
    const inField = toNumberOrNull(text);
    const base = (inField ?? value ?? 0) as number;
    return Number.isFinite(base) ? base : 0;
  };

  const bump = (dir: 1 | -1) => {
    const base = useCurrentNumber();
    const next = clamp(Number((base + dir * step).toFixed(6)), min, max);
    const s = next == null ? "" : String(next);
    setText(s);
    onChange(next);
  };

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.step, disabled && styles.disabled]}
          onPress={() => bump(-1)}
          hitSlop={HIT}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Decrease"
        >
          <Text style={styles.stepText}>–</Text>
        </TouchableOpacity>

        <View style={styles.inputWrap}>
          {prefix ? <Text style={styles.affix}>{prefix}</Text> : null}
          <TextInput
            value={text}
            onChangeText={onChangeText}
            onEndEditing={onEndEditing}
            onBlur={onEndEditing}
            placeholder={placeholder}
            keyboardType={Platform.select({
              ios: "decimal-pad",
              android: "numeric",
              default: "numeric",
            })}
            inputMode="decimal"
            editable={!disabled}
            style={styles.input}
            returnKeyType="done"
          />
          {suffix ? <Text style={styles.affix}>{suffix}</Text> : null}
        </View>

        <TouchableOpacity
          style={[styles.step, disabled && styles.disabled]}
          onPress={() => bump(1)}
          hitSlop={HIT}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Increase"
        >
          <Text style={styles.stepText}>+</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.hintRow}>
        <Text style={styles.hint}>
          Range: {min} – {max} {suffix ?? ""}
        </Text>
        <Text style={styles.hint}>
          Current: {parsed ?? 0} {suffix ?? ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  label: {
    fontSize: 16,
    fontWeight: "700",
    color: BRAND.text,
    marginBottom: 8,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  step: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND.chip,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.border,
  },
  stepText: { fontSize: 20, fontWeight: "800", color: "#111827" },
  disabled: { opacity: 0.5 },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.border,
    backgroundColor: BRAND.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
  },
  input: { flex: 1, fontSize: 18, color: "#111827", paddingVertical: 0 },
  affix: { fontSize: 16, color: "#475569", marginHorizontal: 4 },
  hintRow: {
    marginTop: 8,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  hint: { fontSize: 12, color: BRAND.subtext },
});
