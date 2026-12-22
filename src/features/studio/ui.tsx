import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, type KeyboardTypeOptions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext.tsx";
import { useSnackbar } from "../../components/SnackbarProvider.tsx";
import { useStudio } from "./StudioProvider.tsx";
import type { WardrobeItem } from "../../types/types.ts";

export function StudioPage({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const t = useTheme();
  const navigation = useNavigation();
  const { offline, error, loading, retry } = useStudio();
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={s.back}>
        <Ionicons name="arrow-back" color={t.colors.textPrimary} size={24} />
      </TouchableOpacity>
      <View style={{ flex: 1 }}><Text style={s.title}>{title}</Text>{subtitle && <Text style={s.muted}>{subtitle}</Text>}</View>
    </View>
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {offline && <Notice text="You're offline. Browse your saved wardrobe; reconnect to save changes." />}
      {error && <View><Notice text={error} danger /><Action title="Retry sync" secondary onPress={retry} /></View>}
      {loading && <ActivityIndicator accessibilityLabel="Loading your wardrobe" color={t.colors.primary} />}
      {children}
    </ScrollView>
  </SafeAreaView>;
}
export function Card({ children }: { children: React.ReactNode }) { return <View style={s.card}>{children}</View>; }
export function Heading({ children }: { children: React.ReactNode }) { return <Text style={s.heading}>{children}</Text>; }
export function Muted({ children }: { children: React.ReactNode }) { return <Text style={s.muted}>{children}</Text>; }
export function Notice({ text, danger = false }: { text?: string | null; danger?: boolean }) {
  if (!text) return null;
  return <View accessibilityRole={danger ? "alert" : undefined} style={[s.notice, { backgroundColor: danger ? "#fff0f3" : "#eaf3ff" }]}>
    <Text style={{ color: danger ? "#a61b35" : "#17466e", lineHeight: 21 }}>{text}</Text>
  </View>;
}
export function Field({ label, value, onChangeText, placeholder, keyboardType, multiline = false, maxLength = 1000, editable = true }: {
  label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; keyboardType?: KeyboardTypeOptions; multiline?: boolean; maxLength?: number; editable?: boolean;
}) {
  return <View style={{ gap: 6 }}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label}
    value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#657080"
    keyboardType={keyboardType} multiline={multiline} maxLength={maxLength} editable={editable} autoCorrect={keyboardType ? false : undefined}
    style={[s.input, multiline && { minHeight: 88, textAlignVertical: "top" }]} /></View>;
}
export function Choices<T extends string>({ options, value, onChange, format, disabled = false }: { options: readonly T[]; value: T; onChange: (value: T) => void; format?: (value: T) => string; disabled?: boolean }) {
  return <View style={s.wrap}>{options.map((option) => <TouchableOpacity key={option} disabled={disabled} onPress={() => onChange(option)}
    accessibilityRole="button" accessibilityState={{ selected: option === value, disabled }} style={[s.chip, option === value && s.chipActive]}>
    <Text style={{ color: option === value ? "#fff" : "#212529", fontWeight: "600" }}>{format ? format(option) : option.charAt(0).toUpperCase() + option.slice(1)}</Text>
  </TouchableOpacity>)}</View>;
}
export function Action({ title, onPress, disabled = false, secondary = false, danger = false }: {
  title: string; onPress: () => void; disabled?: boolean; secondary?: boolean; danger?: boolean;
}) {
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={[s.action, { backgroundColor: disabled ? "#d7dae0" : secondary ? "#fff" : danger ? "#b52442" : "#ff4081",
      borderColor: secondary ? "#ccd2da" : "transparent" }]}>
    <Text style={{ color: secondary ? "#212529" : disabled ? "#525c6a" : "#fff", fontWeight: "700", fontSize: 16, textAlign: "center" }}>{title}</Text>
  </TouchableOpacity>;
}
export function ItemRow({ item, onPress, selected, detail, right }: { item: WardrobeItem; onPress?: () => void; selected?: boolean; detail?: string; right?: React.ReactNode }) {
  return <TouchableOpacity disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? "button" : undefined}
    accessibilityLabel={`${item.color} ${item.category}${detail ? `, ${detail}` : ""}`}
    accessibilityState={{ selected }} style={[s.item, selected && { borderColor: "#007bff", backgroundColor: "#edf5ff" }]}>
    <Image source={item.imageUrl ? { uri: item.imageUrl } : require("../../../assets/placeholder.png")}
      style={{ width: 64, height: 72, borderRadius: 10, backgroundColor: "#f6f7f9" }} resizeMode="contain" />
    <View style={{ flex: 1, gap: 3 }}><Text style={s.label}>{item.color} {item.category}</Text>
      {!!item.brand && <Muted>{item.brand}</Muted>}{detail && <Muted>{detail}</Muted>}</View>
    {selected !== undefined && <Ionicons name={selected ? "checkmark-circle" : "ellipse-outline"} size={24} color={selected ? "#007bff" : "#798390"} />}
    {right}
  </TouchableOpacity>;
}
export function ItemPicker({ items, selectedIds, onChange, max = 100, disabled = false }: { items: WardrobeItem[]; selectedIds: string[]; onChange: (ids: string[]) => void; max?: number; disabled?: boolean }) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(30);
  const filtered = items.filter((item) => `${item.category} ${item.color} ${item.brand || ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <View style={{ gap: 8 }}>
    <Field editable={!disabled} label="Find clothing" value={search} onChangeText={(value) => { setSearch(value); setLimit(30); }} placeholder="Search color, category or brand" />
    <Muted>{selectedIds.length} selected · up to {max}</Muted>
    {!!selectedIds.length && <Action title="Clear selection" secondary disabled={disabled} onPress={() => onChange([])} />}
    {filtered.slice(0, limit).map((item) => <ItemRow key={item.id} item={item} selected={selectedIds.includes(item.id)}
      detail={item.careStatus && item.careStatus !== "clean" ? item.careStatus : undefined}
      onPress={disabled ? undefined : () => onChange(selectedIds.includes(item.id) ? selectedIds.filter((id) => id !== item.id)
        : selectedIds.length < max ? [...selectedIds, item.id] : selectedIds)} />)}
    {!filtered.length && <Muted>No matching pieces. Add clothing or change your search.</Muted>}
    {filtered.length > limit && <Action title="Show more clothing" secondary onPress={() => setLimit((count) => count + 30)} />}
  </View>;
}
export function useStudioAction() {
  const { showSnack } = useSnackbar();
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const run = useCallback(async (task: () => Promise<unknown>, success?: string) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(true); setError(null);
    try { await task(); if (success && mounted.current) showSnack(success); return true; }
    catch (cause: any) { if (mounted.current) setError(cause?.message || "Couldn't save. Check your connection and try again."); return false; }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }, [showSnack]);
  return { busy, error, run };
}
export const s = StyleSheet.create({
  page: { padding: 20, paddingBottom: 48, gap: 18 }, header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 18, borderBottomWidth: 1, borderBottomColor: "#e7eaf0" },
  back: { width: 44, height: 44, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#e9ecf1" },
  title: { color: "#212529", fontSize: 25, fontWeight: "700" }, heading: { color: "#212529", fontSize: 20, fontWeight: "700" },
  muted: { color: "#596372", fontSize: 14, lineHeight: 21 }, label: { color: "#212529", fontWeight: "600", fontSize: 15 },
  input: { borderWidth: 1, borderColor: "#ccd2da", borderRadius: 12, backgroundColor: "#fff", color: "#212529", minHeight: 48, padding: 12, fontSize: 16 },
  card: { padding: 18, borderWidth: 1, borderColor: "#e7eaf0", borderRadius: 18, backgroundColor: "#fff", gap: 12 },
  notice: { padding: 14, borderRadius: 12 }, wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: "#ccd2da", paddingHorizontal: 14, minHeight: 44, borderRadius: 24, justifyContent: "center", backgroundColor: "#fff" },
  chipActive: { backgroundColor: "#212529", borderColor: "#212529" }, action: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 14, padding: 12, borderWidth: 1 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, minHeight: 88, borderRadius: 14, borderWidth: 1, borderColor: "#e3e7ed", backgroundColor: "#fff" },
});
