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
  Dimensions,
  RefreshControl,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  collection,
  onSnapshot,
  deleteDoc,
  doc,
  getDocs,
  query,
  orderBy,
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

// ✅ Snackbar + XP
import { useSnackbar } from "../components/SnackbarProvider.tsx";
import { awardXp } from "../utils/awardXp.ts";

// ---------- Responsive ----------
const screenWidth = Dimensions.get("window").width;
const isTablet = screenWidth >= 768;
const numColumns = isTablet ? 3 : 2;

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
    // Firebase Storage download URLs look like:
    // https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<ENCODED_PATH>?alt=media&token=...
    const pathEncoded = imageUrl.split("/o/")[1]?.split("?")[0];
    if (!pathEncoded) return; // may be external or malformed
    const pathDecoded = decodeURIComponent(pathEncoded);
    const imgRef = storageRef(storage, pathDecoded);
    await deleteObject(imgRef);
  } catch {
    // Non-fatal: image may already be gone or not ours
  }
}

// ---------- Header ----------
function Header({
  count,
  onBack,
}: {
  count: number;
  onBack: () => void;
}) {
  const t = useTheme();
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
          Wardrobe
        </Text>
        <Text
          style={[
            t.textStyles.small,
            { color: t.colors.textSecondary, marginTop: 2 },
          ]}
        >
          {count} item{count === 1 ? "" : "s"}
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
  const CARD_IMAGE_HEIGHT = isTablet ? 200 : 160;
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
              : // @ts-ignore - provide a local placeholder if present
                require("../../assets/placeholder.png")
          }
          style={{ width: "100%", height: "100%", resizeMode: "cover" }}
          onLoadStart={onImageLoadStart}
          onLoadEnd={onImageLoadEnd}
        />
        {loading && (
          <ActivityIndicator
            style={{
              position: "absolute",
              top: "45%",
              left: "45%",
            }}
            size="small"
            color={t.colors.textSecondary}
          />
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
        {selected ? "✅ " : ""}
        {item.category.charAt(0).toUpperCase() + item.category.slice(1)}
      </Text>

      <Text
        numberOfLines={1}
        style={[t.textStyles.small, { color: t.colors.textSecondary, marginTop: 2 }]}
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

  const user = auth.currentUser || null;
  const isGuest = !!user?.isAnonymous;

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [firstLoad, setFirstLoad] = useState(true); // replaces separate global spinner
  const [refreshing, setRefreshing] = useState(false); // for pull-to-refresh UI only
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [imgLoadingMap, setImgLoadingMap] = useState<Record<string, boolean>>({});
  const [isPro, setIsPro] = useState(false);

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const horizontalPadding = isTablet ? t.spacing(4) : t.spacing(2);
  const gap = isTablet ? t.spacing(3) : t.spacing(2);

  const cardWidth = useMemo(() => {
    return (
      (screenWidth - horizontalPadding * 2 - gap * (numColumns - 1)) /
      numColumns
    );
  }, [gap, horizontalPadding]);

  // Keep Pro status reasonably fresh when screen is focused
  useFocusEffect(
    useCallback(() => {
      const fetchProStatus = async () => {
        try {
          const customerInfo = await Purchases.getCustomerInfo();
          setIsPro(!!customerInfo?.entitlements?.active?.["Pro"]);
        } catch {
          setIsPro(false);
        }
      };
      fetchProStatus();
    }, [])
  );

  // Live wardrobe subscription — removes the need to “refetch” and avoids double loaders
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setWardrobe([]);
      setFirstLoad(false);
      return;
    }

    const q = query(
      collection(db, "users", uid, "wardrobeItems"),
      orderBy("createdAt", "desc")
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items: WardrobeItem[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as any;
          return {
            id: docSnap.id,
            category: data.category,
            color: data.color,
            imageUrl: data.imageUrl,
          };
        });
        setWardrobe(items);
        setSelectedIds([]); // clear selection on data changes
        setImgLoadingMap({});
        setFirstLoad(false);
        setRefreshing(false);
      },
      (err) => {
        Alert.alert("Error", err?.message || "Failed to load wardrobe.");
        setFirstLoad(false);
        setRefreshing(false);
      }
    );

    return () => unsub();
  }, []);

  const handleSelect = (id: string) => {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
    );
  };

  // ✅ XP + Snackbar: helper to show aggregated results after batch delete
  const showDeleteSnackWithBadges = useCallback(
    (count: number, badges: string[]) => {
      const base = count === 1 ? "Deleted 1 item." : `Deleted ${count} items.`;
      if (badges.length) {
        // Show badges in one toast (compact)
        showSnack(`${base} Badge${badges.length > 1 ? "s" : ""}: ${badges.join(", ")} 🎉`);
      } else {
        // XP value is server-capped; keep message generic
        showSnack(`${base} XP updated.`);
      }
    },
    [showSnack]
  );

  const handleDeleteSelected = async () => {
    const count = selectedIds.length;
    if (!count) return;

    Alert.alert(
      "Delete Items",
      `Are you sure you want to delete ${count} item(s)?`,
      [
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
                  await deleteImageIfOwned(w.imageUrl);
                  await deleteDoc(doc(db, "users", uid, "wardrobeItems", w.id));
                })
              );
            } catch (e) {
              Alert.alert("Error", e instanceof Error ? e.message : String(e));
              return;
            }

            // 2) Award XP (one event per removed item), aggregate badges
            try {
              const newly = new Set<string>();
              for (let i = 0; i < count; i++) {
                // Server enforces daily cap; each call counts toward "Closet Curator"
                const res = await awardXp("remove_item");
                const badges = Array.isArray(res?.newlyEarned) ? res.newlyEarned : [];
                badges.forEach((b: string) => newly.add(b));
              }
              showDeleteSnackWithBadges(count, Array.from(newly));
            } catch {
              // Even if XP call fails, items were deleted. Let user know.
              showSnack(
                count === 1
                  ? "Deleted 1 item."
                  : `Deleted ${count} items.`
              );
            }
          },
        },
      ]
    );
  };

  const atCap = !isPro && wardrobe.length >= FREE_LIMITS.wardrobeItems;

  const handleAddItem = () => {
    if (atCap) {
      Alert.alert(
        "Upgrade Required",
        `Free accounts can add up to ${FREE_LIMITS.wardrobeItems} wardrobe items. Upgrade to Pro for unlimited items.`,
        [
          {
            text: "Go Pro",
            onPress: () => navigation.navigate("Subscription"),
          },
          { text: "Cancel", style: "cancel" },
        ]
      );
      return;
    }
    navigation.navigate("AddItem");
  };

  // Only one bottom bar is visible at a time. Adjust List bottom padding accordingly.
  const selectionActive = selectedIds.length > 0;
  const baseBottomBarHeight = selectionActive ? 76 : 88; // approximate visible height without insets
  const bottomBarTotalHeight = baseBottomBarHeight + insets.bottom; // include safe-area

  const listBottomPadding = useMemo(
    () => t.spacing(2) + bottomBarTotalHeight,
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
        onPress={() => navigation.navigate("EditItem", { item })}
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

  // ✅ Robust key extractor
  const keyExtractor = useCallback(
    (item: WardrobeItem, index: number) =>
      item?.id
        ? String(item.id)
        : `${item?.category ?? "item"}-${item?.color ?? "color"}-${index}`,
    []
  );

  // Pull-to-refresh
  const onRefresh = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setRefreshing(true);
    try {
      await getDocs(collection(db, "users", uid, "wardrobeItems"));
    } catch {
      // ignore
    } finally {
      setRefreshing(false);
    }
  }, []);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.background }}
      // Keep edges off "bottom" because we manage it manually for absolute bars
      edges={["top", "left", "right"]}
    >
      <View style={{ flex: 1, backgroundColor: t.colors.background }}>
        <Header count={wardrobe.length} onBack={() => navigation.goBack()} />

        {/* Guest banner (info only) */}
        {isGuest ? (
          <View
            style={{
              marginHorizontal: isTablet ? t.spacing(4) : t.spacing(2),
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
              your wardrobe across devices.
            </Text>
          </View>
        ) : null}

        <FlatList
          data={wardrobe}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          numColumns={numColumns}
          extraData={{ selectedIds, imgLoadingMap }}
          contentContainerStyle={{
            paddingHorizontal: horizontalPadding,
            paddingTop: t.spacing(1.5),
            paddingBottom: listBottomPadding, // leaves room for the bottom bar + insets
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
                  No wardrobe items yet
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
                  Add your first item to start building outfits.
                </Text>
                <PrimaryButton title="Add Item" onPress={handleAddItem} />
              </View>
            ) : (
              // Initial fill space while first snapshot loads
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
        />

        {/* Bottom actions — ONLY when nothing is selected */}
        {!selectionActive && (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: horizontalPadding,
              paddingTop: t.spacing(1.5),
              // IMPORTANT: add safe-area bottom so it clears the Android navbar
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
                {wardrobe.length} / {FREE_LIMITS.wardrobeItems} items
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
              // IMPORTANT: safe-area for Android/iOS bottom bars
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
            <SecondaryButton
              title="Delete Selected"
              onPress={handleDeleteSelected}
              style={{
                backgroundColor: withAlpha(t.colors.danger, 0.12),
                borderColor: withAlpha(t.colors.danger, 0.4),
              }}
              textStyle={{ color: t.colors.danger, fontWeight: "700" }}
            />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

// Keeping StyleSheet minimal; most styles are inline via theme tokens.
const styles = StyleSheet.create({});
