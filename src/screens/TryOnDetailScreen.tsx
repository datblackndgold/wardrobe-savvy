// src/screens/TryOnDetailScreen.tsx
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Image,
  TouchableOpacity,
  FlatList,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../context/ThemeContext.tsx";
import { auth, db } from "../firebase.ts";
import { doc, onSnapshot, type Timestamp } from "firebase/firestore";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.ts";
import type { WardrobeItem } from "../types/types.ts";

type R = RouteProp<RootStackParamList, "TryOnDetail">;

type TryOnItemSnapshot = {
  id: string;
  imageUrl: string;
  category?: string;
  color?: string;
  confidence?: number;
  transform?: any; // stored, but not needed here
};

type TryOnDoc = {
  createdAt?: Timestamp | null;
  mood?: string | null;
  note?: string | null;
  basePhotoUrl?: string | null;
  compositeUrl?: string | null;
  items?: TryOnItemSnapshot[];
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

export default function TryOnDetailScreen() {
  const t = useTheme();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<R>();
  const tryOnId = route.params.tryOnId;

  const uid = auth.currentUser?.uid ?? null;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<TryOnDoc | null>(null);

  useEffect(() => {
    if (!uid) {
      setData(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    const ref = doc(db, "users", uid, "tryOns", tryOnId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setData(null);
          setLoading(false);
          return;
        }
        setData(snap.data() as any);
        setLoading(false);
      },
      (err) => {
        console.warn("[TryOnDetail] snapshot error:", err);
        setData(null);
        setLoading(false);
      }
    );

    return unsub;
  }, [uid, tryOnId]);

  const TEXT = t.colors.textPrimary;
  const MUTED = t.colors.textSecondary;
  const CARD = t.colors.white;

  const items = useMemo(() => (Array.isArray(data?.items) ? data!.items! : []), [data]);

  const presetItems: WardrobeItem[] = useMemo(() => {
    // Calendar preset expects WardrobeItem[] — these are close enough:
    return items.map((it) => ({
      id: it.id,
      imageUrl: it.imageUrl,
      category: it.category ?? "unknown",
      color: it.color ?? "unknown",
    })) as any;
  }, [items]);

  const hero = data?.compositeUrl || data?.basePhotoUrl || "";

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.colors.background }]}>
      <View style={styles.header}>
        <Text style={[t.textStyles.h2, { color: TEXT }]}>Try-On</Text>
        <Text style={[t.textStyles.small, { color: MUTED }]}>
          {fmt(data?.createdAt ?? null)}
        </Text>
      </View>

      {loading ? (
        <View style={{ padding: 20 }}>
          <ActivityIndicator />
        </View>
      ) : !data ? (
        <View style={{ padding: 20 }}>
          <Text style={{ color: MUTED }}>Try-On not found.</Text>
        </View>
      ) : (
        <>
          <View style={[styles.heroWrap, { borderColor: t.colors.border, backgroundColor: CARD }]}>
            {!!hero ? (
              <Image source={{ uri: hero }} style={styles.hero} resizeMode="cover" />
            ) : (
              <View style={[styles.hero, { backgroundColor: t.colors.muted }]} />
            )}
          </View>

          <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            <Text style={{ color: TEXT, fontWeight: "900", fontSize: 16 }}>
              {data.mood || "Try-On"}
            </Text>
            <Text style={{ color: MUTED, marginTop: 6 }}>
              {data.note || "No note"}
            </Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              onPress={() =>
                nav.navigate("CalendarPlanner", {
                  preset: {
                    mood: data.mood ?? null,
                    note: data.note ?? null,
                    tryOnCompositeUrl: data.compositeUrl ?? null,
                    items: presetItems,
                  },
                })
              }
              style={[styles.btn, { backgroundColor: t.colors.primary }]}
            >
              <Text style={{ color: "#fff", fontWeight: "900" }}>Add to Calendar</Text>
            </TouchableOpacity>
          </View>

          <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            <Text style={{ color: TEXT, fontWeight: "900" }}>Items ({items.length})</Text>
          </View>

          <FlatList
            data={items}
            keyExtractor={(x) => x.id}
            contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
            renderItem={({ item }) => (
              <View style={[styles.itemCard, { borderColor: t.colors.border, backgroundColor: CARD }]}>
                <Image source={{ uri: item.imageUrl }} style={styles.itemImg} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: TEXT, fontWeight: "900" }} numberOfLines={1}>
                    {item.category || "item"}
                  </Text>
                  <Text style={{ color: MUTED }} numberOfLines={1}>
                    {item.color || "unknown"}
                  </Text>
                </View>
              </View>
            )}
            ListEmptyComponent={
              <View style={{ paddingTop: 10 }}>
                <Text style={{ color: MUTED }}>No items saved.</Text>
              </View>
            }
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  heroWrap: {
    height: 340,
    marginHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    marginTop: 8,
  },
  hero: { width: "100%", height: "100%" },
  actions: { flexDirection: "row", paddingHorizontal: 16, paddingTop: 12 },
  btn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  itemCard: {
    flexDirection: "row",
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    marginBottom: 12,
    alignItems: "center",
  },
  itemImg: { width: 54, height: 54, borderRadius: 12, backgroundColor: "#eee" },
});
