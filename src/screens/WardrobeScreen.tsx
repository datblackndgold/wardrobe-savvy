// src/screens/WardrobeScreen.tsx
import React, { useState, useCallback, memo, useMemo, useEffect } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
  RefreshControl,
  TextInput,
  ScrollView,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  collection,
  onSnapshot,
  deleteDoc,
  doc,
  getDocsFromServer,
} from "firebase/firestore";
import { deleteObject, ref as storageRef } from "firebase/storage";
import { auth, db, storage } from "../firebase.ts";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList, WardrobeItem } from "../navigation/types.ts";
import Purchases from "react-native-purchases";
import { Ionicons } from "@expo/vector-icons";
import { FREE_LIMITS } from "../utils/proLimits.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { itemUsage, availableForStyling } from "../features/studio/model.ts";
import { dateFromKey } from "../utils/dateKey.ts";
import { Choices } from "../features/studio/ui.tsx";
import {
  filterWardrobe, normalizeWardrobeItem, wardrobeFilterFor, WARDROBE_FILTERS,
  type WardrobeFilter, type WardrobeSort,
} from "../utils/wardrobeCatalog.ts";

// ✅ Snackbar + XP
import { useSnackbar } from "../components/SnackbarProvider.tsx";
import { awardXp } from "../utils/awardXp.ts";

// ✅ Suggested Changes Panel (Phase 1)
import SuggestedChangesPanel from "../components/SuggestedChangesPanel.tsx";

// Utility to add alpha to a hex color (#RRGGBB)
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Try to delete an image from Firebase Storage if the URL points to our bucket
async function deleteImageIfOwned(imageUrl?: string) {
  if (!imageUrl) return;
  try {
    // https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<ENCODED_PATH>?alt=media&token=...
    const pathEncoded = imageUrl.split("/o/")[1]?.split("?")[0];
    if (!pathEncoded) return;
    const pathDecoded = decodeURIComponent(pathEncoded);
    const imgRef = storageRef(storage, pathDecoded);
    await deleteObject(imgRef);
  } catch {
    // non-fatal
  }
}

// ---------- Header ----------
function Header({ count, onBack }: { count: number; onBack: () => void }) {
  const t = useTheme();
  const isTablet = useWindowDimensions().width >= 768;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: isTablet ? t.spacing(4) : t.spacing(2),
        paddingTop: t.spacing(1),
        paddingBottom: t.spacing(1.5),
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: withAlpha(t.colors.muted, 0.4),
        backgroundColor: t.colors.white,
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
        <Text
          style={[
            t.textStyles.h2,
            { color: t.colors.textPrimary, fontWeight: "700" },
          ]}
        >
          Your wardrobe
        </Text>
        <Text
          style={[
            t.textStyles.small,
            { color: t.colors.textSecondary, marginTop: 2 },
          ]}
        >
          {count} piece{count === 1 ? "" : "s"} to make your own
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );
}

// ---------- Card ----------
const WardrobeCard = memo(function WardrobeCard({
  item,
  selected,
  onPress,
  onLongPress,
  loading,
  cardWidth,
  onImageLoadStart,
  onImageLoadEnd,
}: {
  item: WardrobeItem;
  selected: boolean;
  onPress: () => void;
  onLongPress: () => void;
  loading: boolean;
  cardWidth: number;
  onImageLoadStart: () => void;
  onImageLoadEnd: () => void;
}) {
  const t = useTheme();
  const CARD_IMAGE_HEIGHT = Math.min(220, Math.max(140, cardWidth * 1.05));

  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={200}
      activeOpacity={0.9}
      style={[
        {
          width: cardWidth,
          backgroundColor: t.colors.cardBackground,
          borderColor: withAlpha(t.colors.muted, 0.25),
          borderWidth: 1,
          borderRadius: t.radius.lg,
          padding: t.spacing(1.5),
        },
        selected && {
          borderColor: t.colors.primary,
          backgroundColor: withAlpha(t.colors.primary, 0.08),
        },
        t.shadow.card,
      ]}
      accessibilityLabel={`${item.category} ${item.color}`}
      accessibilityHint="Tap to edit. Long-press to select."
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <View
        style={{
          position: "relative",
          width: "100%",
          height: CARD_IMAGE_HEIGHT,
          borderRadius: t.radius.md,
          overflow: "hidden",
          backgroundColor: withAlpha(t.colors.muted, 0.2),
        }}
      >
        <Image
          source={
            item.imageUrl
              ? { uri: item.imageUrl }
              : // @ts-ignore
              require("../../assets/placeholder.png")
          }
          style={{ width: "100%", height: "100%", resizeMode: "contain" }}
          onLoadStart={onImageLoadStart}
          onLoadEnd={onImageLoadEnd}
        />

        {loading && (
          <ActivityIndicator
            style={{ position: "absolute", top: "45%", left: "45%" }}
            size="small"
            color={t.colors.textSecondary}
          />
        )}
        {(selected || item.isFavorite) && (
          <View style={{ position: "absolute", top: 8, right: 8, padding: 6,
            borderRadius: t.radius.full, backgroundColor: t.colors.white }}>
            <Ionicons name={selected ? "checkmark-circle" : "heart"} size={22}
              color={selected ? t.colors.primary : t.colors.accent} />
          </View>
        )}
      </View>

      <Text
        numberOfLines={1}
        style={[
          t.textStyles.body,
          {
            color: t.colors.textPrimary,
            fontWeight: "700",
            marginTop: t.spacing(1.25),
          },
        ]}
      >
        {item.category.charAt(0).toUpperCase() + item.category.slice(1)}
      </Text>

      <Text
        numberOfLines={1}
        style={[
          t.textStyles.small,
          { color: t.colors.textSecondary, marginTop: 2 },
        ]}
      >
        {item.color}
      </Text>
    </TouchableOpacity>
  );
});

// ---------- Screen ----------
export default function WardrobeScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { showSnack } = useSnackbar();
  const { width: screenWidth } = useWindowDimensions();
  const availableWidth = screenWidth - insets.left - insets.right;
  const isTablet = availableWidth >= 768;
  const numColumns = isTablet ? 3 : 2;
  const { user } = useAuth();
  const studio = useStudio();
  const uid = user?.uid;
  const isGuest = !!user?.isAnonymous;

  const wardrobe = studio.items;
  const firstLoad = studio.loading;
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [imgLoadingMap, setImgLoadingMap] = useState<Record<string, boolean>>(
    {}
  );
  const [isPro, setIsPro] = useState(false);
  const [search, setSearch] = useState("");
  const [careView, setCareView] = useState("all");
  const [filter, setFilter] = useState<WardrobeFilter>("All");
  const [sort, setSort] = useState<WardrobeSort>("recent");
  const [refreshError, setLoadError] = useState<string | null>(null);
  const loadError = refreshError || studio.error;

  const careWardrobe = useMemo(() => wardrobe.filter((item) => careView === "all" || (careView === "ready" ? availableForStyling(item)
    : careView === "archived" ? item.status && item.status !== "active" : item.careStatus === "laundry")), [wardrobe, careView]);
  const panelItems = useMemo(() => wardrobe.map((item) => {
    const usage = itemUsage(item, studio.usageLogs);
    return { ...item, timesWorn: usage.wears, lastWornAt: usage.lastWorn ? dateFromKey(usage.lastWorn) : item.lastWornAt || null };
  }), [wardrobe, studio.usageLogs]);
  const visibleWardrobe = useMemo(
    () => filterWardrobe(careWardrobe, search, filter, sort), [careWardrobe, search, filter, sort]
  );
  const categoryCounts = useMemo(() => {
    const counts = new Map<WardrobeFilter, number>([["All", careWardrobe.length]]);
    careWardrobe.forEach((item) => {
      const group = wardrobeFilterFor(item);
      counts.set(group, (counts.get(group) || 0) + 1);
    });
    return counts;
  }, [careWardrobe]);
  const clearFilters = () => { setSearch(""); setFilter("All"); setCareView("all"); };

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const horizontalPadding = isTablet ? t.spacing(4) : t.spacing(2);
  const gap = isTablet ? t.spacing(3) : t.spacing(2);

  const cardWidth = useMemo(() => {
    return (
      (availableWidth - horizontalPadding * 2 - gap * (numColumns - 1)) /
      numColumns
    );
  }, [gap, horizontalPadding, availableWidth, numColumns]);

  // ✅ Robust Pro check:
  // - Handles "pro" vs "Pro"
  // - Prevents stale state across devices
  useFocusEffect(
    useCallback(() => {
      const fetchProStatus = async () => {
        try {
          const customerInfo = await Purchases.getCustomerInfo();
          const active = (customerInfo as any)?.entitlements?.active || {};
          const hasPro = Object.keys(active).some(
            (k) => k.toLowerCase() === "pro"
          );
          setIsPro(hasPro);
        } catch {
          setIsPro(false);
        }
      };
      fetchProStatus();
    }, [])
  );

  useEffect(() => {
    setSelectedIds([]); setImgLoadingMap({}); setLoadError(null);
  }, [uid]);
  useEffect(() => {
    setSelectedIds((ids) => ids.filter((id) => wardrobe.some((item) => item.id === id)));
  }, [wardrobe]);

  const handleSelect = (id: string) => {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
    );
  };

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const showDeleteSnackWithBadges = useCallback(
    (count: number, badges: string[]) => {
      const base = count === 1 ? "Deleted 1 item." : `Deleted ${count} items.`;
      if (badges.length) {
        showSnack(
          `${base} Badge${badges.length > 1 ? "s" : ""}: ${badges.join(", ")} 🎉`
        );
      } else {
        showSnack(`${base} XP updated.`);
      }
    },
    [showSnack]
  );

  const handleDeleteSelected = async () => {
    const count = selectedIds.length;
    if (!count) return;

    Alert.alert("Delete Items", `Are you sure you want to delete ${count} item(s)?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          // 1) Delete items & images
          try {
            const uid = auth.currentUser?.uid;
            if (!uid) throw new Error("User not logged in");

            const selectedItems = wardrobe.filter((w) =>
              selectedIds.includes(w.id)
            );

            await Promise.all(
              selectedItems.map(async (w) => {
                await deleteDoc(doc(db, "users", uid, "wardrobeItems", w.id));
                await deleteImageIfOwned(w.imageUrl);
              })
            );
          } catch (e) {
            Alert.alert("Error", e instanceof Error ? e.message : String(e));
            return;
          }

          // 2) Award XP and aggregate badges
          try {
            const newly = new Set<string>();
            for (let i = 0; i < count; i++) {
              const res = await awardXp("remove_item");
              const badges = Array.isArray((res as any)?.newlyEarned)
                ? (res as any).newlyEarned
                : [];
              badges.forEach((b: string) => newly.add(b));
            }
            showDeleteSnackWithBadges(count, Array.from(newly));
          } catch {
            showSnack(count === 1 ? "Deleted 1 item." : `Deleted ${count} items.`);
          } finally {
            clearSelection();
          }
        },
      },
    ]);
  };

  // ✅ Safe cap logic (doesn't crash if FREE_LIMITS missing)
  const freeCap =
    typeof (FREE_LIMITS as any)?.wardrobeItems === "number"
      ? (FREE_LIMITS as any).wardrobeItems
      : 25;

  const atCap = !isPro && wardrobe.length >= freeCap;

  const handleAddItem = () => {
    if (atCap) {
      Alert.alert(
        "Upgrade Required",
        `Free accounts can add up to ${freeCap} wardrobe items. Upgrade to Pro for unlimited items.`,
        [
          { text: "Go Pro", onPress: () => navigation.navigate("Subscription") },
          { text: "Cancel", style: "cancel" },
        ]
      );
      return;
    }
    navigation.navigate("AddItem");
  };

  // Only one bottom bar is visible at a time.
  const selectionActive = selectedIds.length > 0;
  const baseBottomBarHeight = selectionActive ? 76 : 92;
  const bottomBarTotalHeight = baseBottomBarHeight + insets.bottom;

  // ✅ IMPORTANT: give the list enough padding so it can scroll past:
  // - SuggestedChangesPanel (in header)
  // - the bottom action bar
  const listBottomPadding = useMemo(
    () => t.spacing(2) + bottomBarTotalHeight + 10,
    [t, bottomBarTotalHeight]
  );

  const renderItem = ({ item }: { item: WardrobeItem }) => {
    const selected = selectedIds.includes(item.id);
    const imgLoading = !!imgLoadingMap[item.id];
    return (
      <WardrobeCard
        item={item}
        selected={selected}
        loading={imgLoading}
        cardWidth={cardWidth}
        onPress={() => selectionActive ? handleSelect(item.id) : navigation.navigate("EditItem", { item })}
        onLongPress={() => handleSelect(item.id)}
        onImageLoadStart={() =>
          setImgLoadingMap((m) => ({ ...m, [item.id]: true }))
        }
        onImageLoadEnd={() =>
          setImgLoadingMap((m) => ({ ...m, [item.id]: false }))
        }
      />
    );
  };

  const keyExtractor = useCallback(
    (item: WardrobeItem, index: number) =>
      item?.id
        ? String(item.id)
        : `${item?.category ?? "item"}-${item?.color ?? "color"}-${index}`,
    []
  );

  // Pull-to-refresh (doesn’t break subscription; just provides user feedback)
  const onRefresh = useCallback(async () => {
    if (!uid) return;
    setRefreshing(true);
    try {
      await getDocsFromServer(collection(db, "users", uid, "wardrobeItems"));
      if (auth.currentUser?.uid !== uid) return;
      setLoadError(null);
    } catch {
      setLoadError("Refresh failed. Your last loaded items are still here.");
    } finally {
      setRefreshing(false);
    }
  }, [uid]);

  // ✅ Make Suggested Changes part of FlatList scroll (fixes “card doesn’t scroll”)
  // ✅ Also: do NOT depend on auth.currentUser?.uid directly (it’s not stable for memo deps)
  const uidForPanel = uid;

  const ListHeader = useMemo(() => {
    return (
      <View style={{ paddingTop: t.spacing(1) }}>
        {loadError && (
          <View accessibilityRole="alert" style={{ padding: t.spacing(2), borderRadius: t.radius.md,
            backgroundColor: withAlpha(t.colors.danger, 0.08) }}>
            <Text style={[t.textStyles.small, { color: t.colors.danger }]}>{loadError}</Text>
            <SecondaryButton title="Try again" onPress={onRefresh} />
          </View>
        )}
        {/* Guest banner */}
        {isGuest ? (
          <View
            style={{
              marginTop: t.spacing(1),
              padding: t.spacing(1.25),
              borderRadius: t.radius.md,
              backgroundColor: withAlpha(t.colors.info, 0.12),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(t.colors.info, 0.3),
            }}
          >
            <Text style={[t.textStyles.small, { color: t.colors.textPrimary }]}>
              You’re in <Text style={{ fontWeight: "700" }}>Guest Mode</Text>.
              Create an account in Profile to sync your wardrobe across devices.
            </Text>
          </View>
        ) : null}

        {/* Suggested Changes Panel (now scrolls with the list) */}
        <View
          style={{
            marginTop: t.spacing(2),
            marginBottom: t.spacing(1),
          }}
        >
          {!firstLoad && !studio.loading && <SuggestedChangesPanel uid={uidForPanel} items={panelItems} collapsedDefault={true} />}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={[t.textStyles.small, { color: t.colors.textSecondary, flex: 1 }]}>
            {visibleWardrobe.length} of {wardrobe.length} pieces
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Change wardrobe sort order"
            style={styles.sortButton} onPress={() => setSort((value) =>
              value === "recent" ? "category" : value === "category" ? "favorites" : "recent")}>
            <Ionicons name="swap-vertical" size={16} color={t.colors.textSecondary} />
            <Text style={[t.textStyles.small, { color: t.colors.textPrimary }]}>
              {sort === "recent" ? "Newest first" : sort === "category" ? "Category A–Z" : "Favorites first"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }, [
    isGuest,
    t,
    horizontalPadding,
    uidForPanel,
    loadError, onRefresh, visibleWardrobe.length, wardrobe.length, sort, firstLoad, studio.loading, panelItems,
  ]);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.background }}
      // Keep edges off "bottom" because we manage it manually for absolute bars
      edges={["top", "left", "right"]}
    >
      <View style={{ flex: 1, backgroundColor: t.colors.background }}>
        <Header count={wardrobe.length} onBack={() => navigation.goBack()} />
        <View style={{ paddingHorizontal: horizontalPadding, paddingTop: t.spacing(2), gap: t.spacing(1) }}>
          <View style={[styles.searchBox, { backgroundColor: t.colors.cardBackground, borderColor: t.colors.inputBorder }]}>
            <Ionicons name="search-outline" size={20} color={t.colors.textSecondary} />
            <TextInput value={search} onChangeText={setSearch} placeholder="Search color, category or brand"
              placeholderTextColor={t.colors.textSecondary} accessibilityLabel="Search your wardrobe"
              autoCorrect={false} returnKeyType="search" style={[t.textStyles.body, { flex: 1, color: t.colors.textPrimary, minHeight: 48 }]} />
            {!!search && <TouchableOpacity onPress={() => setSearch("")} accessibilityRole="button"
              accessibilityLabel="Clear search" style={styles.clearSearch}>
              <Ionicons name="close-circle" size={20} color={t.colors.textSecondary} />
            </TouchableOpacity>}
          </View>
          <Choices options={["all", "ready", "laundry", "archived"]} value={careView} onChange={setCareView} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8 }}>
            {WARDROBE_FILTERS.filter((value) => value === "All" || value === filter || categoryCounts.has(value)).map((value) => (
              <TouchableOpacity key={value} accessibilityRole="button" accessibilityState={{ selected: value === filter }}
                onPress={() => setFilter(value)} style={[styles.filterChip, {
                  backgroundColor: value === filter ? t.colors.textPrimary : t.colors.cardBackground,
                  borderColor: value === filter ? t.colors.textPrimary : t.colors.inputBorder,
                }]}>
                <Text style={[t.textStyles.small, { color: value === filter ? t.colors.white : t.colors.textPrimary, fontWeight: "600" }]}>
                  {value} {categoryCounts.get(value) || 0}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <FlatList
          key={numColumns}
          data={visibleWardrobe}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          numColumns={numColumns}
          extraData={{ selectedIds, imgLoadingMap }}

          // ✅ Header scrolls with list
          ListHeaderComponent={ListHeader}
          stickyHeaderIndices={[]}

          contentContainerStyle={{
            paddingHorizontal: horizontalPadding,
            paddingTop: t.spacing(1.5),
            paddingBottom: listBottomPadding,
            rowGap: gap,
            flexGrow: 1,
          }}
          columnWrapperStyle={
            numColumns > 1
              ? { justifyContent: "space-between", columnGap: gap }
              : undefined
          }
          ListEmptyComponent={
            !firstLoad ? (
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: t.spacing(6),
                  paddingHorizontal: t.spacing(3),
                  gap: t.spacing(1),
                }}
              >
                <Ionicons
                  name="shirt-outline"
                  size={48}
                  color={t.colors.textSecondary}
                  style={{ marginBottom: t.spacing(1) }}
                />
                <Text
                  style={[
                    t.textStyles.h2,
                    { color: t.colors.textPrimary, fontWeight: "700" },
                  ]}
                >
                  {wardrobe.length ? "No matching pieces" : loadError ? "Wardrobe unavailable" : "Your style starts here"}
                </Text>
                <Text
                  style={[
                    t.textStyles.small,
                    {
                      color: t.colors.textSecondary,
                      textAlign: "center",
                      marginBottom: t.spacing(1),
                    },
                  ]}
                >
                  {wardrobe.length ? "Try another search or clear your category filter."
                    : loadError ? "Try loading your wardrobe again." : "Add your first piece, then build outfits from what you own."}
                </Text>
                <PrimaryButton title={wardrobe.length ? "Clear filters" : loadError ? "Try again" : "Add your first piece"}
                  onPress={wardrobe.length ? clearFilters : loadError ? onRefresh : handleAddItem} />
              </View>
            ) : (
              <View style={{ paddingTop: t.spacing(2) }} />
            )
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing || firstLoad}
              onRefresh={onRefresh}
              tintColor={t.colors.textSecondary}
            />
          }
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          removeClippedSubviews={false}
        />

        {/* Bottom actions — ONLY when nothing is selected */}
        {!selectionActive && (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
            }}
          >
            <View
              style={{
                paddingHorizontal: horizontalPadding,
                paddingTop: t.spacing(1.5),
                paddingBottom: t.spacing(2) + insets.bottom,
                backgroundColor: t.colors.white,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: withAlpha(t.colors.muted, 0.4),
              }}
            >
              <PrimaryButton
                title={atCap ? "Unlock Unlimited Wardrobe Items" : "Add Item"}
                onPress={handleAddItem}
              />

              {!isPro && (
                <Text
                  style={[
                    t.textStyles.small,
                    {
                      color: t.colors.textSecondary,
                      textAlign: "center",
                      marginTop: t.spacing(1),
                    },
                  ]}
                >
                  {wardrobe.length} / {freeCap} items
                </Text>
              )}

              {atCap && (
                <TouchableOpacity
                  onPress={() => navigation.navigate("Subscription")}
                  activeOpacity={0.85}
                  style={{
                    marginTop: t.spacing(1),
                    alignSelf: "center",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                  }}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Text
                    style={[
                      t.textStyles.small,
                      { color: t.colors.primary, fontWeight: "600" },
                    ]}
                  >
                    Go Pro for Unlimited Items
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={t.colors.primary}
                  />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Selection bar — ONLY when items are selected */}
        {selectionActive && (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: horizontalPadding,
              paddingTop: t.spacing(1.5),
              paddingBottom: t.spacing(1.5) + insets.bottom,
              backgroundColor: t.colors.white,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: withAlpha(t.colors.muted, 0.4),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text
              style={[
                t.textStyles.body,
                { color: t.colors.danger, fontWeight: "700" },
              ]}
            >
              {selectedIds.length} selected
            </Text>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <SecondaryButton
                title="Clear"
                onPress={clearSelection}
                style={{
                  backgroundColor: withAlpha(t.colors.textSecondary, 0.08),
                  borderColor: withAlpha(t.colors.muted, 0.4),
                }}
                textStyle={{ color: t.colors.textPrimary, fontWeight: "700" }}
              />
              <SecondaryButton
                title="Delete"
                onPress={handleDeleteSelected}
                style={{
                  backgroundColor: withAlpha(t.colors.danger, 0.12),
                  borderColor: withAlpha(t.colors.danger, 0.4),
                }}
                textStyle={{ color: t.colors.danger, fontWeight: "700" }}
              />
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

// Keeping StyleSheet minimal; most styles are inline via theme tokens.
const styles = StyleSheet.create({
  searchBox: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14, borderWidth: 1, borderRadius: 16 },
  clearSearch: { minWidth: 44, minHeight: 48, alignItems: "center", justifyContent: "center" },
  filterChip: { minHeight: 44, paddingHorizontal: 16, justifyContent: "center", borderRadius: 24, borderWidth: 1 },
  sortButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
});
