// src/screens/TryOnHistoryScreen.tsx
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase.ts";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from "firebase/firestore";
import { useTheme } from "../context/ThemeContext.tsx";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.ts";

type TryOnRow = {
  id: string;
  createdAt?: Timestamp | null;
  mood?: string | null;
  note?: string | null;
  basePhotoUrl?: string | null;
  compositeUrl?: string | null;
  itemsCount: number;
};

function fmt(ts?: Timestamp | null) {
  try {
    if (!ts) return "";
    const d = ts.toDate();
    return `${d.toLocaleDateString()} • ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  } catch {
    return "";
  }
}

export default function TryOnHistoryScreen() {
  const t = useTheme();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<TryOnRow[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUid(u?.uid ?? null));
    return unsub;
  }, []);

  useEffect(() => {
    if (!uid) {
      setRows([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    const qy = query(collection(db, "users", uid, "tryOns"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      qy,
      (snap) => {
        const next: TryOnRow[] = snap.docs.map((d) => {
          const data = d.data() as any;
          const items = Array.isArray(data?.items) ? data.items : [];
          return {
            id: d.id,
            createdAt: data?.createdAt ?? null,
            mood: data?.mood ?? null,
            note: data?.note ?? null,
            basePhotoUrl: data?.basePhotoUrl ?? null,
            compositeUrl: data?.compositeUrl ?? null,
            itemsCount: items.length,
          };
        });
        setRows(next);
        setLoading(false);
      },
      (err) => {
        console.warn("[TryOnHistory] snapshot error:", err);
        setRows([]);
        setLoading(false);
      }
    );

    return unsub;
  }, [uid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;

    return rows.filter((r) => {
      const hay = `${r.mood ?? ""} ${r.note ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rows, search]);

  const TEXT = t.colors.textPrimary;
  const MUTED = t.colors.textSecondary;
  const CARD = t.colors.white;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.colors.background }]}>
      <View style={styles.header}>
        <Text style={[t.textStyles.h2, { color: TEXT }]}>Try-On History</Text>
        <Text style={[t.textStyles.small, { color: MUTED }]}>
          Your saved try-ons (composites + notes).
        </Text>

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search mood / note…"
          placeholderTextColor={MUTED}
          style={[
            styles.search,
            { borderColor: t.colors.border, backgroundColor: CARD, color: TEXT },
          ]}
        />
      </View>

      {loading ? (
        <View style={{ padding: 20 }}>
          <ActivityIndicator />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 24 }}
          renderItem={({ item }) => {
            const img = item.compositeUrl || item.basePhotoUrl || "";
            return (
              <TouchableOpacity
                onPress={() => nav.navigate("TryOnDetail", { tryOnId: item.id })}
                style={[
                  styles.card,
                  { backgroundColor: CARD, borderColor: t.colors.border },
                ]}
              >
                <View style={styles.row}>
                  <View style={styles.thumbWrap}>
                    {!!img ? (
                      <Image source={{ uri: img }} style={styles.thumb} />
                    ) : (
                      <View style={[styles.thumb, { backgroundColor: t.colors.muted }]} />
                    )}
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={{ color: TEXT, fontWeight: "900" }} numberOfLines={1}>
                      {item.mood || "Try-On"}
                    </Text>

                    <Text style={{ color: MUTED, marginTop: 2 }} numberOfLines={2}>
                      {item.note || "No note"}
                    </Text>

                    <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
                      <Text style={{ color: MUTED, fontSize: 12 }}>
                        {fmt(item.createdAt)}
                      </Text>
                      <Text style={{ color: MUTED, fontSize: 12 }}>
                        {item.itemsCount} items
                      </Text>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={{ paddingTop: 12 }}>
              <Text style={{ color: MUTED }}>
                No try-ons saved yet. Create one and tap “Save”.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  search: {
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  thumbWrap: { width: 78, height: 78, borderRadius: 14, overflow: "hidden" },
  thumb: { width: "100%", height: "100%" },
});
