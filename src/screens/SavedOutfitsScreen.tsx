// src/screens/SavedOutfitsScreen.tsx
import React, { useCallback, useMemo, useState, useEffect, memo } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Dimensions,
  StyleSheet,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import {
  collection,
  onSnapshot,
  deleteDoc,
  doc,
  query,
  orderBy,
  getDocs,
} from "firebase/firestore";
import { auth, db } from "../firebase.ts";
import { useTheme } from "../context/ThemeContext.tsx";

type SavedOutfit = {
  id: string;
  imageUrl?: string;
  title?: string;
  tags?: string[];
};

// ---------- Responsive ----------
const screenWidth = Dimensions.get("window").width;
const isTablet = screenWidth >= 768;
const numColumns = isTablet ? 3 : 2;

// ---------- Utils ----------
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ---------- Small UI bits ----------
function PrimaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      disabled={disabled}
      style={[
        {
          height: 52,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.primary,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: theme.spacing(2),
        },
        theme.shadow.md,
        disabled && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function DangerButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          paddingHorizontal: theme.spacing(2),
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.danger,
          alignItems: "center",
          justifyContent: "center",
        },
        theme.shadow.sm,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ---------- Header ----------
function Header({ count, onBack }: { count: number; onBack: () => void }) {
  const theme = useTheme();
  const H_PAD = isTablet ? theme.spacing(4) : theme.spacing(2);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: H_PAD,
        paddingTop: theme.spacing(1),
        paddingBottom: theme.spacing(1.5),
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: withAlpha(theme.colors.muted, 0.4),
        backgroundColor: theme.colors.white,
      }}
    >
      <TouchableOpacity
        onPress={onBack}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          marginRight: theme.spacing(1),
          backgroundColor: withAlpha(theme.colors.textSecondary, 0.08),
        }}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={22} color={theme.colors.textPrimary} />
      </TouchableOpacity>

      <View style={{ flex: 1 }}>
        <Text style={[theme.textStyles.h2, { color: theme.colors.textPrimary, fontWeight: "700" }]}>
          Saved Outfits
        </Text>
        <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary, marginTop: 2 }]}>
          {count} saved
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );
}

// ---------- Tag Chip ----------
const TagChip = memo(function TagChip({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: theme.radius.md,
        backgroundColor: withAlpha(theme.colors.info, 0.15),
        marginRight: 6,
        marginBottom: 6,
      }}
    >
      <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
});

// ---------- Outfit Card ----------
const OutfitCard = memo(function OutfitCard({
  item,
  selected,
  onToggleSelect,
  onUnsave,
  onOpen,
}: {
  item: SavedOutfit;
  selected: boolean;
  onToggleSelect: () => void;
  onUnsave: () => void;
  onOpen?: () => void;
}) {
  const theme = useTheme();
  const CARD_IMAGE_HEIGHT = isTablet ? 220 : 180;
  const [imgLoading, setImgLoading] = useState(true);
  const [imgError, setImgError] = useState(false);

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onToggleSelect}
      onLongPress={onToggleSelect}
      delayLongPress={200}
      style={[
        {
          backgroundColor: theme.colors.cardBackground,
          borderColor: withAlpha(theme.colors.muted, 0.25),
          borderWidth: 1,
          borderRadius: theme.radius.lg,
          padding: theme.spacing(1.5),
        },
        selected && { borderColor: theme.colors.primary, backgroundColor: withAlpha(theme.colors.primary, 0.08) },
        theme.shadow.card,
      ]}
      accessibilityRole="button"
      accessibilityLabel={item.title || "Saved outfit"}
      accessibilityHint="Tap to select. Use the Unsave button to remove."
    >
      <View
        style={{
          position: "relative",
          width: "100%",
          height: CARD_IMAGE_HEIGHT,
          borderRadius: theme.radius.md,
          overflow: "hidden",
          backgroundColor: withAlpha(theme.colors.muted, 0.2),
        }}
      >
        {imgLoading && !imgError && (
          <ActivityIndicator style={{ position: "absolute", top: "45%", left: "45%" }} />
        )}
        {imgError ? (
          <View
            style={{
              flex: 1,
              backgroundColor: withAlpha(theme.colors.muted, 0.25),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="image" size={28} color={theme.colors.textSecondary} />
          </View>
        ) : (
          <Image
            source={
              item.imageUrl
                ? { uri: item.imageUrl }
                : // @ts-ignore local fallback if you have one
                  require("../../assets/placeholder.png")
            }
            onLoadEnd={() => setImgLoading(false)}
            onError={() => {
              setImgError(true);
              setImgLoading(false);
            }}
            style={{ width: "100%", height: "100%", resizeMode: "cover" }}
          />
        )}

        {selected && (
          <View
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              backgroundColor: withAlpha("#000000", 0.4),
              borderRadius: 16,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Text style={[theme.textStyles.small, { color: theme.colors.white }]}>Selected</Text>
          </View>
        )}
      </View>

      {(item.title || selected) && (
        <Text
          numberOfLines={1}
          style={[
            theme.textStyles.body,
            { color: theme.colors.textPrimary, fontWeight: "700", marginTop: theme.spacing(1.25) },
          ]}
        >
          {selected ? "✅ " : ""}
          {item.title || "Saved outfit"}
        </Text>
      )}

      {!!item.tags?.length && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
          {item.tags.slice(0, 3).map((tag, idx) => (
            <TagChip key={`${tag}-${idx}`} text={tag} />
          ))}
        </View>
      )}

      <View
        style={{
          marginTop: theme.spacing(1.25),
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: theme.spacing(1),
        }}
      >
        <TouchableOpacity
          onPress={onUnsave}
          activeOpacity={0.85}
          style={{
            flex: 1,
            height: 44,
            borderRadius: theme.radius.md,
            backgroundColor: withAlpha(theme.colors.danger, 0.12),
            alignItems: "center",
            justifyContent: "center",
          }}
          accessibilityRole="button"
          accessibilityLabel="Unsave outfit"
        >
          <Text style={[theme.textStyles.body, { color: theme.colors.danger, fontWeight: "700" }]}>Unsave</Text>
        </TouchableOpacity>

        {onOpen ? (
          <TouchableOpacity
            onPress={onOpen}
            activeOpacity={0.85}
            style={{
              flex: 1,
              height: 44,
              borderRadius: theme.radius.md,
              backgroundColor: withAlpha(theme.colors.primary, 0.12),
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityRole="button"
            accessibilityLabel="Open outfit details"
          >
            <Text style={[theme.textStyles.body, { color: theme.colors.primary, fontWeight: "700" }]}>Open</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </TouchableOpacity>
  );
});

// ---------- Screen ----------
export default function SavedOutfitsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();

  const [items, setItems] = useState<SavedOutfit[]>([]);
  const [firstLoad, setFirstLoad] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const H_PAD = isTablet ? theme.spacing(4) : theme.spacing(2);
  const gap = isTablet ? theme.spacing(3) : theme.spacing(2);
  const cardWidth = useMemo(
    () => (screenWidth - H_PAD * 2 - gap * (numColumns - 1)) / numColumns,
    [H_PAD, gap]
  );

  const isGuest = !!auth.currentUser?.isAnonymous;

  // ---- Live subscription to favoritesOutfits
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setItems([]);
      setFirstLoad(false);
      return;
    }
    const q = query(
      collection(db, "users", uid, "favoritesOutfits"),
      orderBy("createdAt", "desc")
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const rows: SavedOutfit[] = snapshot.docs.map((d) => {
          const data: any = d.data() || {};
          return {
            id: d.id,
            imageUrl: data.imageUrl,
            title: data.title,
            tags: Array.isArray(data.tags) ? data.tags : undefined,
          };
        });
        setItems(rows);
        setSelectedIds([]);
        setFirstLoad(false);
        setRefreshing(false);
      },
      (err) => {
        Alert.alert("Error", err?.message || "Failed to load saved outfits.");
        setFirstLoad(false);
        setRefreshing(false);
      }
    );
    return () => unsub();
  }, []);

  // Pull-to-refresh (snapshot already keeps it live; this is a soft ping)
  const onRefresh = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setRefreshing(true);
    try {
      await getDocs(collection(db, "users", uid, "favoritesOutfits"));
    } finally {
      setRefreshing(false);
    }
  }, []);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleUnsaveOne = async (id: string) => {
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("User not logged in");
      await deleteDoc(doc(db, "users", uid, "favoritesOutfits", id));
      // snapshot updates UI
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Unable to unsave outfit.");
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedIds.length) return;
    Alert.alert(
      "Remove Saved Outfits",
      `Remove ${selectedIds.length} selected outfit(s)?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              const uid = auth.currentUser?.uid;
              if (!uid) throw new Error("User not logged in");
              await Promise.all(
                selectedIds.map((id) => deleteDoc(doc(db, "users", uid, "favoritesOutfits", id)))
              );
            } catch (e: any) {
              Alert.alert("Error", e?.message || "Unable to remove selected outfits.");
            }
          },
        },
      ]
    );
  };

  const openOutfit = (_outfit: SavedOutfit) => {
    // navigation.navigate('OutfitDetail', { outfit: _outfit })
  };

  const renderItem = ({ item }: { item: SavedOutfit }) => {
    const selected = selectedIds.includes(item.id);
    return (
      <View style={{ width: cardWidth }}>
        <OutfitCard
          item={item}
          selected={selected}
          onToggleSelect={() => toggleSelect(item.id)}
          onUnsave={() => handleUnsaveOne(item.id)}
          onOpen={() => openOutfit(item)}
        />
      </View>
    );
  };

  const keyExtractor = useCallback((it: SavedOutfit, index: number) => it?.id ?? `outfit-${index}`, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={["top", "left", "right"]}>
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <Header count={items.length} onBack={() => navigation.goBack()} />

        {/* Gentle nudge for guests */}
        {isGuest ? (
          <View
            style={{
              marginHorizontal: H_PAD,
              marginTop: theme.spacing(1),
              padding: theme.spacing(1.25),
              borderRadius: theme.radius.md,
              backgroundColor: withAlpha(theme.colors.info, 0.12),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(theme.colors.info, 0.3),
            }}
          >
            <Text style={[theme.textStyles.small, { color: theme.colors.textPrimary }]}>
              You’re in <Text style={{ fontWeight: "700" }}>Guest Mode</Text>. Create an account in Profile to sync
              saved outfits across devices.
            </Text>
          </View>
        ) : null}

        <FlatList
          data={items}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          numColumns={numColumns}
          extraData={selectedIds}
          contentContainerStyle={{
            paddingHorizontal: H_PAD,
            paddingTop: theme.spacing(1.5),
            paddingBottom: theme.spacing(12),
            rowGap: gap,
            flexGrow: 1,
          }}
          columnWrapperStyle={numColumns > 1 ? { justifyContent: "space-between", columnGap: gap } : undefined}
          ListEmptyComponent={
            !firstLoad ? (
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: theme.spacing(6),
                  paddingHorizontal: theme.spacing(3),
                  gap: theme.spacing(1),
                }}
              >
                <Ionicons
                  name="heart-outline"
                  size={48}
                  color={theme.colors.textSecondary}
                  style={{ marginBottom: theme.spacing(1) }}
                />
                <Text style={[theme.textStyles.h2, { color: theme.colors.textPrimary, fontWeight: "700" }]}>
                  No saved outfits yet
                </Text>
                <Text
                  style={[
                    theme.textStyles.small,
                    { color: theme.colors.textSecondary, textAlign: "center", marginBottom: theme.spacing(1) },
                  ]}
                >
                  Save your favorite looks to find them faster later.
                </Text>
                <PrimaryButton label="Go to Wardrobe" onPress={() => navigation.navigate("Wardrobe" as never)} />
              </View>
            ) : (
              <View style={{ paddingTop: theme.spacing(2) }} />
            )
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing || firstLoad}
              onRefresh={onRefresh}
              tintColor={theme.colors.textSecondary}
            />
          }
        />

        {/* Bottom bulk action bar */}
        {selectedIds.length > 0 && (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: H_PAD,
              paddingVertical: theme.spacing(1.5),
              backgroundColor: theme.colors.white,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: withAlpha(theme.colors.muted, 0.4),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={[theme.textStyles.body, { color: theme.colors.danger, fontWeight: "700" }]}>
              {selectedIds.length} selected
            </Text>
            <DangerButton label="Remove Selected" onPress={handleDeleteSelected} />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
