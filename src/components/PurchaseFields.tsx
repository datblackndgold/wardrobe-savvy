// src/components/PurchaseFields.tsx
import React, { useMemo } from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";

/**
 * PurchaseFieldsValue
 * - price: user-entered string like "24.99" (we sanitize but keep as string)
 * - currency: ISO code like "USD" (auto-upcased, 2–4 letters accepted)
 * - store: free text (brand/shop)
 * - dateISO: "YYYY-MM-DD" (we lightly normalize if user types digits only)
 * - notes: free text
 */
export type PurchaseFieldsValue = {
  price: string;
  currency: string;
  store: string;
  dateISO: string; // "YYYY-MM-DD"
  notes: string;
};

type Props = {
  value: PurchaseFieldsValue;
  onChange: (v: PurchaseFieldsValue) => void;

  /** Show inline validation messages (optional). */
  showErrors?: boolean;

  /** Autofocus price input (optional). */
  autoFocusPrice?: boolean;
};

/* ------------------------------ Sanitizers ------------------------------ */

/** Keep digits and at most one decimal point; clamp to 2 decimals. */
function sanitizePrice(input: string): string {
  let out = input.replace(/[^0-9.]/g, "");

  // Only one dot
  const firstDot = out.indexOf(".");
  if (firstDot !== -1) {
    out = out.slice(0, firstDot + 1) + out.slice(firstDot + 1).replace(/\./g, "");
  }

  // If starts with ".", make it "0."
  if (out.startsWith(".")) out = "0" + out;

  // Limit to 2 decimals
  if (out.includes(".")) {
    const [intPart, decPart = ""] = out.split(".");
    out = intPart + "." + decPart.slice(0, 2);
  }

  // Prevent leading zero spam like "0005"
  out = out.replace(/^0+(\d)/, "$1");

  return out;
}

function sanitizeCurrency(input: string): string {
  // Letters only, upcase, limit length (2–4 chars covers USD, EUR, JPY, GBP, etc.)
  return input.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4);
}

/** Accepts "YYYY-MM-DD" or raw digits "YYYYMMDD" and formats to "YYYY-MM-DD". */
function normalizeDateISO(input: string): string {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // If user typed digits only, auto-insert hyphens
  const digits = trimmed.replace(/\D/g, "").slice(0, 8); // YYYYMMDD
  if (digits.length < 5) return digits; // too short to format
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

/* ------------------------------ Validators ------------------------------ */

function isValidPrice(s: string): boolean {
  if (!s) return true; // blank = optional
  return /^\d+(\.\d{1,2})?$/.test(s);
}

function isValidCurrency(s: string): boolean {
  if (!s) return true; // optional; parent may default to user's pref currency
  return /^[A-Z]{2,4}$/.test(s);
}

function isValidDateISO(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map((x) => parseInt(x, 10));
  if (m < 1 || m > 12) return false;
  if (d < 1 || d > 31) return false;
  const dt = new Date(s + "T00:00:00");
  // Guard against JS date rollover (e.g., 2025-02-31 -> Mar 3)
  return dt.getFullYear() === y && dt.getMonth() + 1 === m && dt.getDate() === d;
}

/* --------------------------------- UI ---------------------------------- */

export default function PurchaseFields({
  value,
  onChange,
  showErrors = false,
  autoFocusPrice = false,
}: Props) {
  const priceError = useMemo(
    () => (showErrors && value.price ? !isValidPrice(value.price) : false),
    [showErrors, value.price]
  );

  const currencyError = useMemo(
    () => (showErrors && value.currency ? !isValidCurrency(value.currency) : false),
    [showErrors, value.currency]
  );

  const dateError = useMemo(
    () => (showErrors && value.dateISO ? !isValidDateISO(value.dateISO) : false),
    [showErrors, value.dateISO]
  );

  return (
    <View style={{ marginTop: 16 }}>
      <Text style={styles.h2}>Purchase Details (optional)</Text>

      {/* Price */}
      <Text style={styles.label}>Price</Text>
      <TextInput
        testID="pf-price"
        placeholder="e.g., 24.99"
        keyboardType="decimal-pad"
        value={value.price}
        onChangeText={(t) => onChange({ ...value, price: sanitizePrice(t) })}
        onBlur={() => {
          // Normalize ".99" → "0.99", lone "." → ""; "12." → "12"
          let p = value.price.trim();
          if (p === ".") p = "";
          if (/^\.\d{1,2}$/.test(p)) p = "0" + p;
          if (/^\d+\.$/.test(p)) p = p.replace(/\.$/, "");
          onChange({ ...value, price: p });
        }}
        style={[styles.input, priceError && styles.inputError]}
        autoFocus={autoFocusPrice}
        inputMode="decimal"
      />
      <Text style={styles.hint}>Numbers only. Examples: 10, 24.99. Leave blank if unknown.</Text>
      {priceError && <Text style={styles.error}>Enter a valid amount (max 2 decimals).</Text>}

      {/* Currency */}
      <Text style={styles.label}>Currency</Text>
      <TextInput
        testID="pf-currency"
        placeholder="USD"
        autoCapitalize="characters"
        value={value.currency}
        onChangeText={(t) => onChange({ ...value, currency: sanitizeCurrency(t) })}
        style={[styles.input, currencyError && styles.inputError]}
        maxLength={4}
      />
      <Text style={styles.hint}>ISO code (USD, EUR, GBP, JPY...).</Text>
      {currencyError && <Text style={styles.error}>Use 2–4 letters, e.g., USD.</Text>}

      {/* Store */}
      <Text style={styles.label}>Store</Text>
      <TextInput
        testID="pf-store"
        placeholder="e.g., Uniqlo"
        value={value.store}
        onChangeText={(t) => onChange({ ...value, store: t })}
        style={styles.input}
        autoCapitalize="words"
      />

      {/* Date */}
      <Text style={styles.label}>Purchase Date</Text>
      <TextInput
        testID="pf-date"
        placeholder="YYYY-MM-DD"
        value={value.dateISO}
        onChangeText={(t) => onChange({ ...value, dateISO: normalizeDateISO(t) })}
        onBlur={() => {
          const s = value.dateISO.trim();
          const normalized = normalizeDateISO(s);
          onChange({ ...value, dateISO: normalized });
        }}
        style={[styles.input, dateError && styles.inputError]}
        inputMode="numeric"
        autoCapitalize="none"
      />
      <Text style={styles.hint}>Format: 2025-10-15</Text>
      {dateError && <Text style={styles.error}>Enter a valid date (YYYY-MM-DD).</Text>}

      {/* Notes */}
      <Text style={styles.label}>Notes</Text>
      <TextInput
        testID="pf-notes"
        placeholder="optional"
        value={value.notes}
        onChangeText={(t) => onChange({ ...value, notes: t })}
        style={[styles.input, { height: 80, textAlignVertical: "top" }]}
        multiline
      />
    </View>
  );
}

const styles = StyleSheet.create({
  h2: { fontSize: 16, fontWeight: "800", marginBottom: 8 },
  label: { fontSize: 12, color: "#444", marginTop: 10, marginBottom: 6 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#ccc",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#fafafa",
  },
  inputError: {
    borderColor: "#d33",
    backgroundColor: "#fff5f5",
  },
  hint: { fontSize: 11, color: "#666", marginTop: 4 },
  error: { fontSize: 12, color: "#c62828", marginTop: 4, fontWeight: "600" },
});
