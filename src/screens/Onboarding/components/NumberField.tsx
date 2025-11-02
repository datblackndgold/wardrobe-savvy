import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";

type Props = {
  value: number | null | undefined;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  prefix?: string;   // e.g. "$"
  suffix?: string;   // e.g. "hrs"
  placeholder?: string;
  disabled?: boolean;
};

function clamp(n: number, lo = -Infinity, hi = Infinity) {
  return Math.min(Math.max(n, lo), hi);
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
  const [text, setText] = useState(value?.toString() ?? "");

  // keep text in sync if parent value changes externally
  useEffect(() => {
    const s = value === null || value === undefined ? "" : String(value);
    if (s !== text) setText(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const parsed = useMemo(() => {
    if (text.trim() === "") return null;
    const n = Number(text.replace(/[^0-9.]/g, ""));
    return Number.isFinite(n) ? n : null;
  }, [text]);

  const commit = (n: number | null) => {
    if (n === null || Number.isNaN(n)) return;
    onChange(clamp(n, min, max));
  };

  const inc = () => commit(clamp((value ?? 0) + step, min, max));
  const dec = () => commit(clamp((value ?? 0) - step, min, max));

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.step, disabled && styles.disabled]}
          onPress={dec}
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
            onChangeText={setText}
            onBlur={() => commit(parsed)}
            onSubmitEditing={() => commit(parsed)}
            placeholder={placeholder}
            keyboardType="numeric"
            inputMode="decimal"
            editable={!disabled}
            style={styles.input}
          />
          {suffix ? <Text style={styles.affix}>{suffix}</Text> : null}
        </View>

        <TouchableOpacity
          style={[styles.step, disabled && styles.disabled]}
          onPress={inc}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Increase"
        >
          <Text style={styles.stepText}>+</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.hintRow}>
        <Text style={styles.hint}>
          {min} – {max} {suffix ?? ""}
        </Text>
        <Text style={styles.hint}>
          Current: {value ?? 0} {suffix ?? ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  label: { fontSize: 16, fontWeight: "700", color: "#0f172a", marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  step: {
    width: 44, height: 44, borderRadius: 12,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "#f1f5f9", borderWidth: StyleSheet.hairlineWidth, borderColor: "#e2e8f0",
  },
  stepText: { fontSize: 20, fontWeight: "800", color: "#111827" },
  disabled: { opacity: 0.5 },
  inputWrap: {
    flex: 1, flexDirection: "row", alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#e2e8f0",
    backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 12, height: 48,
  },
  input: { flex: 1, fontSize: 18, color: "#111827", paddingVertical: 0 },
  affix: { fontSize: 16, color: "#475569", marginHorizontal: 4 },
  hintRow: { marginTop: 8, flexDirection: "row", justifyContent: "space-between" },
  hint: { fontSize: 12, color: "#64748b" },
});
