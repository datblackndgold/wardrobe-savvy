// src/screens/FavoritesScreen.tsx
import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  Alert,
  FlatList,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import {
  collection,
  doc,
  onSnapshot,
  deleteDoc,
  QueryDocumentSnapshot,
  DocumentData,
} from "firebase/firestore";
import { auth, db } from "../firebase.ts";
import Purchases from "react-native-purchases";
import Toast from "react-native-toast-message";
import { formatDistanceToNow } from "date-fns";
import { useTheme } from "../context/ThemeContext.tsx";

// If you already have RootStackParamList in navigation/types.ts, import it and delete this local type.
type RootStackParamList = {
  Favorites: { onProUpgrade?: () => void } | undefined;
  Subscription: { onProUpgrade?: () => Promise<void> | void } | undefined;
};

type FavoritesNav = NativeStackNavigationProp<RootStackParamList, "Favorites">;
type FavoritesRoute = RouteProp<RootStackParamList, "Favorites">;

type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  createdAt?: any;
  _docId?: string;
};

type Outfit = {
  items: WardrobeItem[];
  createdAt?: any;
  _docId?: string;
};

// Prefer using your central FREE_LIMITS; fall back if missing
const LOCAL_FREE_LIMITS = {
  favorites: 3,
  favoritesOutfits: 1,
};

function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function FavoritesScreen() {
  const t = useTheme();
  const navigation = useNavigation<FavoritesNav>();
  const route = useRoute<FavoritesRoute>();
  const user = auth.currentUser || null;
  const uid = user?.uid || null;
  const isGuest = !!user?.isAnonymous;

  const [wardrobeFavorites, setWardrobeFavorites] = useState<WardrobeItem[]>([]);
  const [outfitFavorites, setOutfitFavorites] = useState<Outfit[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPro, setIsPro] = useState(false);

  const FREE_LIMITS = LOCAL_FREE_LIMITS; // or import from ../utils/proLimits.ts

  // --- Pro status ---
  const fetchProStatus = useCallback(async () => {
    try {
      // @ts-ignore RevenueCat types may vary
      const info = await Purchases.getCustomerInfo();
      setIsPro(!!info?.entitlements?.active?.["Pro"]);
    } catch {
      setIsPro(false);
    }
  }, []);

  // If opened with onProUpgrade, run once and clear it
  useEffect(() => {
    if (route.params?.onProUpgrade && typeof route.params.onProUpgrade === "function") {
      Promise.resolve(route.params.onProUpgrade()).finally(() => {
        navigation.setParams({ onProUpgrade: undefined });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.onProUpgrade]);

  useEffect(() => {
    fetchProStatus();
  }, [fetchProStatus]);

  // --- Live subscriptions ---
  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const favItemsRef = collection(db, "users", uid, "favorites");
    const favOutfitsRef = collection(doc(db, "users", uid), "favoritesOutfits");

    const unsubItems = onSnapshot(
      favItemsRef,
      (snap) => {
        const rows: WardrobeItem[] = snap.docs
          .map((d: QueryDocumentSnapshot<DocumentData>) => ({
            ...(d.data() as WardrobeItem),
            _docId: d.id,
          }))
          .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setWardrobeFavorites(rows);
        setLoading(false);
      },
      (err) => {
        console.warn("favorites items snapshot error:", err);
        setLoading(false);
      }
    );

    const unsubOutfits = onSnapshot(
      favOutfitsRef,
      (snap) => {
        const rows: Outfit[] = snap.docs
          .map((d: QueryDocumentSnapshot<DocumentData>) => ({
            ...(d.data() as Outfit),
            _docId: d.id,
          }))
          .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setOutfitFavorites(rows);
      },
      (err) => {
        console.warn("favorites outfits snapshot error:", err);
      }
    );

    return () => {
      unsubItems();
      unsubOutfits();
    };
  }, [uid]);

  const showToast = (message: string) => {
    // @ts-ignore
    Toast.show({ type: "success", text1: message, position: "bottom", visibilityTime: 2000 });
  };

  const removeWardrobeItem = useCallback(
    async (docId: string) => {
      try {
        if (!uid) throw new Error("Not signed in");
        await deleteDoc(doc(db, "users", uid, "favorites", docId));
        showToast("Item removed from favorites");
      } catch (err) {
        Alert.alert("Failed to remove favorite item", String(err));
      }
    },
    [uid]
  );

  const removeOutfit = useCallback(
    async (docId: string) => {
      try {
        if (!uid) throw new Error("Not signed in");
        await deleteDoc(doc(db, "users", uid, "favoritesOutfits", docId));
        showToast("Outfit removed from favorites");
      } catch (err) {
        Alert.alert("Failed to remove favorite outfit", String(err));
      }
    },
    [uid]
  );

  const confirmDelete = useCallback(
    (type: "item" | "outfit", docId: string) => {
      Alert.alert(
        "Remove from Favorites",
        `Are you sure you want to remove this ${type}?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: () => {
              if (type === "item") removeWardrobeItem(docId);
              else removeOutfit(docId);
            },
          },
        ]
      );
    },
    [removeWardrobeItem, removeOutfit]
  );

  // ✅ Key extractors as plain functions (no hooks). This avoids hook-order issues.
  const keyFavItem = (it: WardrobeItem, index: number) =>
    it._docId ?? it.id ?? `${it.category ?? "item"}-${it.color ?? "color"}-${index}`;

  const keyOutfitItem = (it: WardrobeItem, index: number) =>
    it.id ?? `${it.category ?? "item"}-${it.color ?? "color"}-${index}`;

  const overItemLimit = !isPro && wardrobeFavorites.length >= FREE_LIMITS.favorites;
  const overOutfitLimit = !isPro && outfitFavorites.length >= FREE_LIMITS.favoritesOutfits;

  const Header = () => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: t.spacing(2),
        paddingTop: t.spacing(1),
        paddingBottom: t.spacing(1.5),
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: withAlpha(t.colors.muted, 0.4),
        backgroundColor: t.colors.white,
      }}
    >
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          marginRight: t.spacing(1),
          backgroundColor: withAlpha(t.colors.textSecondary, 0.08),
        }}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={22} color={t.colors.textPrimary} />
      </TouchableOpacity>

      <View style={{ flex: 1 }}>
        <Text style={[t.textStyles.h2, { color: t.colors.textPrimary, fontWeight: "700" }]}>
          Favorites
        </Text>
        <Text style={[t.textStyles.small, { color: t.colors.textSecondary, marginTop: 2 }]}>
          Items & outfits you’ve saved
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );

  // --- Not signed in ---
  if (!uid) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.background, alignItems: "center", justifyContent: "center" }}
        edges={["top", "left", "right"]}
      >
        <StatusBar barStyle="dark-content" />
        <Ionicons name="warning-outline" size={48} color={t.colors.textSecondary} />
        <Text style={[t.textStyles.h3, { marginTop: 12 }]}>Please sign in to view favorites</Text>
      </SafeAreaView>
    );
  }

  // --- Pro wall when totally empty ---
  if (!isPro && wardrobeFavorites.length === 0 && outfitFavorites.length === 0 && !loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right"]}>
        <StatusBar barStyle="dark-content" />
        <Header />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: t.spacing(3) }}>
          <Ionicons name="star" size={60} color={t.colors.accent} style={{ marginBottom: 16 }} />
          <Text style={[t.textStyles.h2, { color: t.colors.textPrimary, fontWeight: "700", marginBottom: 8 }]}>
            Unlock Favorites
          </Text>
          <Text
            style={[
              t.textStyles.body,
              { color: t.colors.textSecondary, textAlign: "center", maxWidth: 420, marginBottom: t.spacing(2) },
            ]}
          >
            Save and view your favorite items and outfits by upgrading to Wardrobe Savvy Pro.
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("Subscription", { onProUpgrade: fetchProStatus })}
            activeOpacity={0.85}
            style={{
              height: 52,
              borderRadius: t.radius.lg,
              backgroundColor: t.colors.primary,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: t.spacing(3),
            }}
          >
            <Text style={[t.textStyles.button, { color: t.colors.white }]}>Go Pro to Unlock Favorites</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right"]}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: t.colors.background }}>
        <Header />

        {/* Guest banner (info only) */}
        {isGuest ? (
          <View
            style={{
              marginHorizontal: t.spacing(2),
              marginTop: t.spacing(1),
              padding: t.spacing(1.25),
              borderRadius: t.radius.md,
              backgroundColor: withAlpha(t.colors.info, 0.12),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(t.colors.info, 0.3),
            }}
          >
            <Text style={[t.textStyles.small, { color: t.colors.textPrimary }]}>
              You’re in <Text style={{ fontWeight: "700" }}>Guest Mode</Text>. Create an account in Profile to sync
              favorites across devices.
            </Text>
          </View>
        ) : null}

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: t.spacing(2), paddingTop: t.spacing(1.5), paddingBottom: t.spacing(3) }}
          showsVerticalScrollIndicator={false}
        >
          {/* Favorite Items */}
          {wardrobeFavorites.length > 0 && (
            <View style={{ marginBottom: t.spacing(3) }}>
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
                <Text style={[t.textStyles.h3, { color: t.colors.textPrimary, fontWeight: "700" }]}>
                  Favorite Items{" "}
                  <Text style={{ color: t.colors.primary }}>
                    ({wardrobeFavorites.length}/{isPro ? "∞" : FREE_LIMITS.favorites})
                  </Text>
                </Text>
              </View>

              <FlatList
                data={wardrobeFavorites}
                keyExtractor={keyFavItem}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingVertical: 4 }}
                renderItem={({ item }) => (
                  <View
                    style={{
                      width: 120,
                      marginRight: 14,
                      borderRadius: t.radius.md,
                      backgroundColor: t.colors.white,
                      overflow: "hidden",
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: withAlpha(t.colors.muted, 0.25),
                    }}
                  >
                    <Image
                      source={{ uri: item.imageUrl }}
                      style={{ width: "100%", height: 120, backgroundColor: withAlpha(t.colors.muted, 0.2) }}
                    />
                    <View style={{ padding: 8 }}>
                      <Text style={[t.textStyles.small, { color: t.colors.textPrimary, fontWeight: "700" }]} numberOfLines={1}>
                        {item.category}
                      </Text>
                      <Text style={[t.textStyles.small, { color: t.colors.textSecondary }]} numberOfLines={1}>
                        {item.color}
                      </Text>
                      {!!item.createdAt?.seconds && (
                        <Text
                          style={[
                            t.textStyles.small,
                            { color: t.colors.textSecondary, marginTop: 2, fontSize: 12 },
                          ]}
                        >
                          Saved {formatDistanceToNow(new Date(item.createdAt.seconds * 1000))} ago
                        </Text>
                      )}
                    </View>

                    <TouchableOpacity
                      onPress={() => confirmDelete("item", item._docId!)}
                      activeOpacity={0.85}
                      style={{
                        position: "absolute",
                        top: 6,
                        right: 6,
                        backgroundColor: t.colors.white,
                        borderRadius: 12,
                        padding: 4,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: withAlpha(t.colors.muted, 0.25),
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Remove favorite item"
                      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                      <Ionicons name="trash" size={18} color={t.colors.danger} />
                    </TouchableOpacity>
                  </View>
                )}
              />

              {overItemLimit && (
                <View
                  style={{
                    marginTop: 12,
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: withAlpha(t.colors.primary, 0.12),
                    borderRadius: t.radius.md,
                    padding: 12,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(t.colors.primary, 0.25),
                  }}
                >
                  <Ionicons name="lock-closed" size={22} color={t.colors.primary} />
                  <View style={{ marginLeft: 8, flex: 1 }}>
                    <Text style={[t.textStyles.body, { color: t.colors.textPrimary, marginBottom: 6 }]}>
                      Free limit reached! Go Pro to save unlimited favorite items.
                    </Text>
                    <TouchableOpacity
                      onPress={() => navigation.navigate("Subscription", { onProUpgrade: fetchProStatus })}
                      activeOpacity={0.85}
                      style={{
                        alignSelf: "flex-start",
                        backgroundColor: t.colors.primary,
                        paddingHorizontal: 16,
                        paddingVertical: 12,
                        borderRadius: t.radius.lg,
                      }}
                    >
                      <Text style={[t.textStyles.small, { color: t.colors.white, fontWeight: "700" }]}>Unlock Pro</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Saved Outfits */}
          {outfitFavorites.length > 0 && (
            <View style={{ marginBottom: t.spacing(1) }}>
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
                <Text style={[t.textStyles.h3, { color: t.colors.textPrimary, fontWeight: "700" }]}>
                  Saved Outfits{" "}
                  <Text style={{ color: t.colors.primary }}>
                    ({outfitFavorites.length}/{isPro ? "∞" : FREE_LIMITS.favoritesOutfits})
                  </Text>
                </Text>
              </View>

              {outfitFavorites.map((outfit, idx) => (
                <View
                  key={outfit._docId || `outfit-${idx}`}
                  style={{
                    backgroundColor: t.colors.white,
                    borderRadius: t.radius.md,
                    padding: t.spacing(1.5),
                    marginBottom: t.spacing(1.5),
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(t.colors.muted, 0.25),
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    {!!outfit.createdAt?.seconds ? (
                      <Text style={[t.textStyles.small, { color: t.colors.textSecondary, fontSize: 12 }]}>
                        Saved {formatDistanceToNow(new Date(outfit.createdAt.seconds * 1000))} ago
                      </Text>
                    ) : (
                      <View />
                    )}
                    <TouchableOpacity
                      onPress={() => confirmDelete("outfit", outfit._docId!)}
                      accessibilityRole="button"
                      accessibilityLabel="Remove favorite outfit"
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Ionicons name="trash" size={20} color={t.colors.danger} />
                    </TouchableOpacity>
                  </View>

                  <FlatList
                    data={outfit.items}
                    keyExtractor={keyOutfitItem}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingTop: 8 }}
                    renderItem={({ item }) => (
                      <View
                        style={{
                          width: 120,
                          marginRight: 12,
                          borderRadius: t.radius.md,
                          overflow: "hidden",
                          backgroundColor: t.colors.white,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: withAlpha(t.colors.muted, 0.25),
                        }}
                      >
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={{ width: "100%", height: 120, backgroundColor: withAlpha(t.colors.muted, 0.2) }}
                        />
                        <View style={{ padding: 8 }}>
                          <Text
                            style={[t.textStyles.small, { color: t.colors.textPrimary, fontWeight: "700" }]}
                            numberOfLines={1}
                          >
                            {item.category}
                          </Text>
                          <Text style={[t.textStyles.small, { color: t.colors.textSecondary }]} numberOfLines={1}>
                            {item.color}
                          </Text>
                        </View>
                      </View>
                    )}
                  />
                </View>
              ))}

              {overOutfitLimit && (
                <View
                  style={{
                    marginTop: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: withAlpha(t.colors.primary, 0.12),
                    borderRadius: t.radius.md,
                    padding: 12,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(t.colors.primary, 0.25),
                  }}
                >
                  <Ionicons name="lock-closed" size={22} color={t.colors.primary} />
                  <View style={{ marginLeft: 8, flex: 1 }}>
                    <Text style={[t.textStyles.body, { color: t.colors.textPrimary, marginBottom: 6 }]}>
                      Free limit reached! Go Pro to save unlimited favorite outfits.
                    </Text>
                    <TouchableOpacity
                      onPress={() => navigation.navigate("Subscription", { onProUpgrade: fetchProStatus })}
                      activeOpacity={0.85}
                      style={{
                        alignSelf: "flex-start",
                        backgroundColor: t.colors.primary,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: t.radius.sm,
                      }}
                    >
                      <Text style={[t.textStyles.small, { color: t.colors.white, fontWeight: "700" }]}>Unlock Pro</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {loading && (
            <View style={{ marginTop: t.spacing(2), alignItems: "center" }}>
              <ActivityIndicator size="large" color={t.colors.primary} />
            </View>
          )}

          {!loading && wardrobeFavorites.length === 0 && outfitFavorites.length === 0 && (
            <View style={{ alignItems: "center", paddingVertical: t.spacing(6), paddingHorizontal: t.spacing(3) }}>
              <Ionicons name="star-outline" size={48} color={t.colors.textSecondary} style={{ marginBottom: t.spacing(1) }} />
              <Text style={[t.textStyles.h2, { color: t.colors.textPrimary, fontWeight: "700" }]}>No favorites yet</Text>
              <Text
                style={[
                  t.textStyles.small,
                  { color: t.colors.textSecondary, textAlign: "center", marginTop: 4, maxWidth: 420 },
                ]}
              >
                Tap the ♥ when viewing items or outfits to save them here.
              </Text>
            </View>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
