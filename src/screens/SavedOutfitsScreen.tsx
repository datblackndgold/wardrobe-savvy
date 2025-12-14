// src/screens/SavedOutfitsScreen.tsx
import React, {
  useCallback,
  useMemo,
  useState,
  useEffect,
  useRef,
  memo,
} from "react";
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
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import {
  collection,
  deleteDoc,
  doc,
  query,
  orderBy,
  getDocs,
  limit,
  startAfter,
  where,
  updateDoc,
} from "firebase/firestore";
import { auth, db } from "../firebase.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { awardXpRemoveItem } from "../utils/awardXp.ts";

const Toast = require("react-native-toast-message").default;

/* =============================== Types ================================== */

type WardrobeItem = {
  id: string;
  imageUrl: string;
  category?: string;
  color?: string;
  confidence?: number; // optional per-item conf if present
};

type Season = "all" | "spring" | "summer" | "fall" | "winter";
type SortKey = "createdAt" | "confidence" | "name";

type SavedOutfit = {
  id: string;

  // v2 fields:
  name?: string;
  items?: WardrobeItem[];
  tags?: string[];
  season?: Season;
  confidence?: number; // 0..1 or 0..100
  createdAt?: any; // Firestore Timestamp
  createdAtISO?: string;
  hash?: string;
  schemaVersion?: number;

  // Legacy/fallback fields:
  imageUrl?: string; // older single-image saves
  title?: string;
};

/* ============================= Responsive =============================== */

const screenWidth = Dimensions.get("window").width;
const isTablet = screenWidth >= 768;
const numColumns = isTablet ? 3 : 2;
const PAGE_SIZE = 20;

/* ================================ Utils ================================= */

function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Fast deterministic hash (for duplicate prevention)
function simpleHash(str: string): string {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = (h1 ^ (h1 >>> 16)) >>> 0;
  h2 = (h2 ^ (h2 >>> 16)) >>> 0;
  return (h1.toString(16) + h2.toString(16)).padStart(16, "0");
}

// Must mirror saveOutfit.ts to keep hashes identical
function buildOutfitHash(
  items: WardrobeItem[] | undefined,
  tags: string[] | undefined,
  season: Season | undefined
) {
  const payload = {
    itemIds: [...new Set((items ?? []).map((i) => String(i.id)))].sort(),
    tags: (tags ?? [])
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .sort(),
    season: (season ?? "all").toLowerCase(),
  };
  return simpleHash(JSON.stringify(payload));
}

function toPct(conf?: number) {
  if (conf == null) return undefined;
  if (conf <= 1) return Math.round(conf * 100);
  return Math.round(conf);
}

const seasons: Season[] = ["all", "spring", "summer", "fall", "winter"];

/** robust image getter (future-proof if fields evolve) */
function getItemImageUrl(it: any): string | undefined {
  if (!it) return undefined;
  return (
    it.imageUrl ||
    it.photoUrl ||
    it.thumbnailUrl ||
    it.uri ||
    it.url ||
    (Array.isArray(it.images) ? it.images[0] : undefined) ||
    undefined
  );
}

/** Build up to 4 preview images for an outfit (items[] preferred; legacy imageUrl fallback). */
function getOutfitPreviewImages(o: SavedOutfit): string[] {
  const urls: string[] = [];

  // Prefer v2 items array
  if (Array.isArray(o.items)) {
    for (const it of o.items) {
      const u = getItemImageUrl(it);
      if (u) urls.push(u);
    }
  }

  // Legacy fallback if items missing/empty
  if (urls.length === 0 && o.imageUrl) {
    urls.push(o.imageUrl);
  }

  // de-dupe, keep order, cap at 4
  return Array.from(new Set(urls)).slice(0, 4);
}

/* ============================== Small UI ================================ */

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
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function DangerButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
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
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/* =============================== Header ================================= */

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
        <Text
          style={[
            theme.textStyles.h2,
            { color: theme.colors.textPrimary, fontWeight: "700" },
          ]}
        >
          Saved Outfits
        </Text>
        <Text
          style={[
            theme.textStyles.small,
            { color: theme.colors.textSecondary, marginTop: 2 },
          ]}
        >
          {count} saved
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );
}

/* ============================== Tag Chip ================================ */

const TagChip = memo(function TagChip({
  text,
  active,
  onPress,
}: {
  text: string;
  active?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: theme.radius.md,
        backgroundColor: active
          ? withAlpha(theme.colors.primary, 0.18)
          : withAlpha(theme.colors.info, 0.15),
        marginRight: 6,
        marginBottom: 6,
      }}
    >
      <Text
        style={[
          theme.textStyles.small,
          { color: active ? theme.colors.textPrimary : theme.colors.textSecondary },
        ]}
        numberOfLines={1}
      >
        #{text}
      </Text>
    </TouchableOpacity>
  );
});

/* =============================== Card =================================== */

const OutfitCard = memo(function OutfitCard({
  item,
  selected,
  selectionActive,
  onToggleSelect,
  onUnsave,
  onShare,
  onEdit,
}: {
  item: SavedOutfit;
  selected: boolean;
  selectionActive: boolean;
  onToggleSelect: () => void;
  onUnsave: () => void;
  onShare: () => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const CARD_IMAGE_HEIGHT = isTablet ? 220 : 180;

  const previewImages = useMemo(() => getOutfitPreviewImages(item), [item]);
  const confPct = toPct(item.confidence);
  const itemCount = Array.isArray(item.items) ? item.items.length : undefined;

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
        selected && {
          borderColor: theme.colors.primary,
          backgroundColor: withAlpha(theme.colors.primary, 0.08),
        },
        theme.shadow.card,
      ]}
      accessibilityRole="button"
      accessibilityLabel={item.name || item.title || "Saved outfit"}
      accessibilityHint="Tap to select."
    >
      {/* Preview container */}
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
        {/* 0 images */}
        {previewImages.length === 0 ? (
          <View
            style={{
              flex: 1,
              backgroundColor: withAlpha(theme.colors.muted, 0.25),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="images-outline" size={28} color={theme.colors.textSecondary} />
          </View>
        ) : null}

        {/* 1 image */}
        {previewImages.length === 1 ? (
          <Image
            source={{ uri: previewImages[0] }}
            style={{ width: "100%", height: "100%", resizeMode: "cover" }}
          />
        ) : null}

        {/* 2–4 collage */}
        {previewImages.length >= 2 ? (
          <View style={{ width: "100%", height: "100%", flexDirection: "row", flexWrap: "wrap" }}>
            {previewImages.map((u, i) => (
              <Image
                key={`${u}-${i}`}
                source={{ uri: u }}
                style={{
                  width: "50%",
                  height: "50%",
                  resizeMode: "cover",
                }}
              />
            ))}
            {/* If we only have 2 or 3 images, fill the empty tile(s) */}
            {previewImages.length === 2 ? (
              <>
                <View style={{ width: "50%", height: "50%", backgroundColor: withAlpha("#000000", 0.04) }} />
                <View style={{ width: "50%", height: "50%", backgroundColor: withAlpha("#000000", 0.04) }} />
              </>
            ) : previewImages.length === 3 ? (
              <View style={{ width: "50%", height: "50%", backgroundColor: withAlpha("#000000", 0.04) }} />
            ) : null}
          </View>
        ) : null}

        {/* top-right badge: Selected / match */}
        {(selected || confPct != null) && (
          <View
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              backgroundColor: withAlpha("#000000", 0.45),
              borderRadius: 16,
              paddingHorizontal: 8,
              paddingVertical: 4,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            {selected ? (
              <Text style={[theme.textStyles.small, { color: theme.colors.white }]}>
                Selected
              </Text>
            ) : null}
            {confPct != null ? (
              <Text style={[theme.textStyles.small, { color: theme.colors.white }]}>
                {confPct}% match
              </Text>
            ) : null}
          </View>
        )}

        {/* bottom-left: item count */}
        {typeof itemCount === "number" && itemCount > 0 ? (
          <View
            style={{
              position: "absolute",
              left: 8,
              bottom: 8,
              backgroundColor: withAlpha("#000000", 0.45),
              borderRadius: 14,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Text style={[theme.textStyles.small, { color: theme.colors.white }]}>
              {itemCount} item{itemCount === 1 ? "" : "s"}
            </Text>
          </View>
        ) : null}
      </View>

      <Text
        numberOfLines={1}
        style={[
          theme.textStyles.body,
          {
            color: theme.colors.textPrimary,
            fontWeight: "700",
            marginTop: theme.spacing(1.25),
          },
        ]}
      >
        {(selected ? "✅ " : "") + (item.name || item.title || "Saved outfit")}
      </Text>

      {!!item.tags?.length && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
          {item.tags.slice(0, 3).map((tag, idx) => (
            <TagChip key={`${tag}-${idx}`} text={tag} />
          ))}
        </View>
      )}

      {/* Hide per-card actions when multi-select is active */}
      {!selectionActive ? (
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
              minWidth: 86,
              borderRadius: theme.radius.md,
              backgroundColor: withAlpha(theme.colors.danger, 0.12),
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityRole="button"
            accessibilityLabel="Unsave outfit"
          >
            <Text
              numberOfLines={1}
              style={[
                theme.textStyles.body,
                { color: theme.colors.danger, fontWeight: "700" },
              ]}
            >
              Unsave
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onShare}
            activeOpacity={0.85}
            style={{
              flex: 1,
              height: 44,
              borderRadius: theme.radius.md,
              backgroundColor: withAlpha(theme.colors.info, 0.12),
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityRole="button"
            accessibilityLabel="Share outfit"
          >
            <Text
              numberOfLines={1}
              style={[
                theme.textStyles.body,
                { color: theme.colors.textPrimary, fontWeight: "700" },
              ]}
            >
              Share
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onEdit}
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
            accessibilityLabel="Edit outfit"
          >
            <Text
              numberOfLines={1}
              style={[
                theme.textStyles.body,
                { color: theme.colors.primary, fontWeight: "700" },
              ]}
            >
              Edit
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ height: 8 }} />
      )}
    </TouchableOpacity>
  );
});

/* ============================== Screen ================================== */

export default function SavedOutfitsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [rows, setRows] = useState<SavedOutfit[]>([]);
  const [firstLoad, setFirstLoad] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyMore, setBusyMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [lastDocSnap, setLastDocSnap] = useState<any>(null);

  // Search / filters / sort
  const [search, setSearch] = useState("");
  const [season, setSeason] = useState<Season>("all");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");

  // Edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [editData, setEditData] = useState<SavedOutfit | null>(null);
  const [editName, setEditName] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editSeason, setEditSeason] = useState<Season>("all");
  const [savingEdit, setSavingEdit] = useState(false);

  // Share capture refs
  const shareRefs = useRef<Record<string, any>>({});

  const H_PAD = isTablet ? theme.spacing(4) : theme.spacing(2);
  const gap = isTablet ? theme.spacing(3) : theme.spacing(2);
  const cardWidth = useMemo(
    () => (screenWidth - H_PAD * 2 - gap * (numColumns - 1)) / numColumns,
    [H_PAD, gap]
  );

  const isGuest = !!auth.currentUser?.isAnonymous;
  const uid = auth.currentUser?.uid;

  /* -------------------------- Base query helpers ------------------------- */

  const savedCol = useMemo(() => {
    if (!uid) return null;
    return collection(db, "users", uid, "savedOutfits");
  }, [uid]);

  const buildBaseQuery = useCallback(() => {
    if (!savedCol) return null;
    if (sortKey === "createdAt")
      return query(savedCol, orderBy("createdAt", "desc"), limit(PAGE_SIZE));
    if (sortKey === "confidence")
      return query(savedCol, orderBy("confidence", "desc"), limit(PAGE_SIZE));
    return query(savedCol, orderBy("name", "asc"), limit(PAGE_SIZE));
  }, [savedCol, sortKey]);

  const fetchFirst = useCallback(async () => {
    if (!uid || !buildBaseQuery()) {
      setRows([]);
      setHasMore(false);
      setFirstLoad(false);
      return;
    }
    setFirstLoad(true);
    try {
      const snap = await getDocs(buildBaseQuery()!);
      const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as SavedOutfit[];
      setRows(docs);
      setLastDocSnap(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to load saved outfits.");
    } finally {
      setFirstLoad(false);
    }
  }, [uid, buildBaseQuery]);

  const fetchMore = useCallback(async () => {
    if (!uid || !savedCol || !hasMore || busyMore || !lastDocSnap) return;
    setBusyMore(true);
    try {
      const base =
        sortKey === "createdAt"
          ? query(savedCol, orderBy("createdAt", "desc"))
          : sortKey === "confidence"
          ? query(savedCol, orderBy("confidence", "desc"))
          : query(savedCol, orderBy("name", "asc"));

      const qMore = query(base, startAfter(lastDocSnap), limit(PAGE_SIZE));
      const snap = await getDocs(qMore);
      const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as SavedOutfit[];
      setRows((prev) => [...prev, ...docs]);
      setLastDocSnap(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to load more outfits.");
    } finally {
      setBusyMore(false);
    }
  }, [uid, savedCol, hasMore, busyMore, lastDocSnap, sortKey]);

  useEffect(() => {
    fetchFirst();
  }, [fetchFirst]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchFirst();
    setRefreshing(false);
  }, [fetchFirst]);

  /* ----------------------- Derived filter/search locally ----------------- */

  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();
    return rows.filter((o) => {
      // season filter
      const oseason = (o.season ?? "all") as Season;
      if (season !== "all" && oseason !== season) return false;

      // tag filter
      if (selectedTags.length > 0) {
        const setSel = new Set(selectedTags.map((t) => t.toLowerCase()));
        const myTags = (o.tags ?? []).map((t) => t.toLowerCase());
        const overlap = myTags.some((t) => setSel.has(t));
        if (!overlap) return false;
      }

      // search (name/title/tags)
      if (!s) return true;
      const nameHit = (o.name ?? o.title ?? "").toLowerCase().includes(s);
      const tagHit = (o.tags ?? []).some((t) => t.toLowerCase().includes(s));
      return nameHit || tagHit;
    });
  }, [rows, search, season, selectedTags]);

  const allTags = useMemo(() => {
    const bag = new Set<string>();
    rows.forEach((o) => (o.tags ?? []).forEach((t) => bag.add(t)));
    return Array.from(bag).sort();
  }, [rows]);

  /* ----------------------- Selection / bulk remove ----------------------- */

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleUnsaveOne = async (id: string) => {
    try {
      if (!uid) throw new Error("User not logged in");
      await deleteDoc(doc(db, "users", uid, "savedOutfits", id));
      setRows((prev) => prev.filter((p) => p.id !== id));
      setSelectedIds((prev) => prev.filter((x) => x !== id));

      Toast.show({
        type: "success",
        text1: "Outfit removed",
        text2: "This outfit has been removed from your saved list.",
      });

      // XP (best-effort)
      try {
        const xpRes = await awardXpRemoveItem({
          screen: "SavedOutfitsScreen",
          mode: "single",
          outfitId: id,
        });
        const gained = (xpRes as any)?.newXp ?? 0;
        if (gained > 0) {
          Toast.show({
            type: "success",
            text1: `+${gained} XP`,
            text2: "You earned XP for cleaning up saved outfits.",
          });
        }
      } catch (xpErr: any) {
        console.log("[XP] remove_item(single) error:", xpErr);
        const msg = xpErr?.message || "Could not update XP for this action.";
        Toast.show({
          type: "info",
          text1: "XP not added",
          text2: msg,
        });
      }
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
              if (!uid) throw new Error("User not logged in");
              await Promise.all(
                selectedIds.map((id) =>
                  deleteDoc(doc(db, "users", uid, "savedOutfits", id))
                )
              );
              const removedCount = selectedIds.length;
              setRows((prev) => prev.filter((p) => !selectedIds.includes(p.id)));
              setSelectedIds([]);

              Toast.show({
                type: "success",
                text1: "Outfits removed",
                text2: `Removed ${removedCount} saved outfit${removedCount > 1 ? "s" : ""}.`,
              });

              // XP (best-effort)
              try {
                const xpRes = await awardXpRemoveItem({
                  screen: "SavedOutfitsScreen",
                  mode: "bulk",
                  count: removedCount,
                });
                const gained = (xpRes as any)?.newXp ?? 0;
                if (gained > 0) {
                  Toast.show({
                    type: "success",
                    text1: `+${gained} XP`,
                    text2: "You earned XP for cleaning up saved outfits.",
                  });
                }
              } catch (xpErr: any) {
                console.log("[XP] remove_item(bulk) error:", xpErr);
                const msg = xpErr?.message || "Could not update XP for this action.";
                Toast.show({
                  type: "info",
                  text1: "XP not added",
                  text2: msg,
                });
              }
            } catch (e: any) {
              Alert.alert("Error", e?.message || "Unable to remove selected outfits.");
            }
          },
        },
      ]
    );
  };

  /* ----------------------------- Edit modal ------------------------------ */

  const openEdit = useCallback((o: SavedOutfit) => {
    setEditData(o);
    setEditName(o.name || o.title || "");
    setEditTags((o.tags ?? []).join(", "));
    setEditSeason((o.season ?? "all") as Season);
    setEditOpen(true);
  }, []);

  const closeEdit = useCallback(() => {
    setEditOpen(false);
    setEditData(null);
    setEditName("");
    setEditTags("");
    setEditSeason("all");
  }, []);

  const saveEdit = useCallback(async () => {
    if (!editData || !uid) return;

    const newName = editName.trim();
    const newTags = editTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const newSeason = editSeason;

    if (!newName) {
      Alert.alert("Name required", "Please enter a name for this outfit.");
      return;
    }

    const hash = buildOutfitHash(editData.items ?? [], newTags, newSeason);

    try {
      setSavingEdit(true);

      const qDup = query(
        collection(db, "users", uid, "savedOutfits"),
        where("hash", "==", hash),
        limit(1)
      );
      const snap = await getDocs(qDup);
      const dupHit = snap.docs.find((d) => d.id !== editData.id);
      if (dupHit) {
        Alert.alert("Duplicate outfit", "An outfit with the same items/tags/season already exists.");
        setSavingEdit(false);
        return;
      }

      const ref = doc(db, "users", uid, "savedOutfits", editData.id);
      await updateDoc(ref, {
        name: newName,
        tags: newTags,
        season: newSeason,
        hash,
      });

      setRows((prev) =>
        prev.map((p) =>
          p.id === editData.id
            ? { ...p, name: newName, tags: newTags, season: newSeason, hash }
            : p
        )
      );

      closeEdit();
      Toast.show({
        type: "success",
        text1: "Outfit updated",
        text2: "Your outfit details were updated.",
      });
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Failed to update outfit.");
    } finally {
      setSavingEdit(false);
    }
  }, [editData, uid, editName, editTags, editSeason, closeEdit]);

  /* --------------------------- Share (capture) --------------------------- */

  const onShare = useCallback(async (o: SavedOutfit) => {
    const node = shareRefs.current[o.id];
    if (!node) {
      Alert.alert("Share not ready", "Please try again in a moment.");
      return;
    }
    try {
      const uri = await captureRef(node, { format: "png", quality: 1 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          dialogTitle: `Share ${o.name || o.title || "outfit"}`,
          mimeType: "image/png",
          UTI: "public.png",
        });
      } else {
        const FS = FileSystem as unknown as {
          documentDirectory?: string | null;
          cacheDirectory?: string | null;
          copyAsync?: (args: { from: string; to: string }) => Promise<void>;
        };

        const baseDir = FS.documentDirectory ?? FS.cacheDirectory ?? null;
        if (!baseDir || typeof FS.copyAsync !== "function") {
          Alert.alert("Save not supported", "Cannot access a writable directory on this platform.");
          return;
        }

        const dest = `${baseDir}outfit-${o.id}.png`;
        await FS.copyAsync!({ from: uri, to: dest });
        Alert.alert("Saved image", `Saved to: ${dest}`);
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Failed to share.");
    }
  }, []);

  /* ----------------------------- Renderers ------------------------------- */

  const selectionActive = selectedIds.length > 0;

  const renderItem = ({ item }: { item: SavedOutfit }) => {
    const selected = selectedIds.includes(item.id);
    return (
      <View
        style={{ width: cardWidth }}
        ref={(node) => {
          shareRefs.current[item.id] = node;
        }}
        collapsable={false}
      >
        <OutfitCard
          item={item}
          selected={selected}
          selectionActive={selectionActive}
          onToggleSelect={() => toggleSelect(item.id)}
          onUnsave={() => handleUnsaveOne(item.id)}
          onShare={() => onShare(item)}
          onEdit={() => openEdit(item)}
        />
      </View>
    );
  };

  const keyExtractor = useCallback(
    (it: SavedOutfit, index: number) => it?.id ?? `outfit-${index}`,
    []
  );

  const Footer = useCallback(() => {
    if (!hasMore) return <View style={{ height: 24 }} />;
    return (
      <View style={{ paddingVertical: 16 }}>
        {busyMore ? (
          <ActivityIndicator />
        ) : (
          <TouchableOpacity
            style={{
              alignSelf: "center",
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 10,
              backgroundColor: "rgba(0,0,0,0.06)",
            }}
            onPress={fetchMore}
          >
            <Text style={[theme.textStyles.body, { color: theme.colors.textPrimary }]}>
              Load more
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }, [hasMore, busyMore, fetchMore, theme]);

  /* -------------------------------- UI ---------------------------------- */

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      edges={["top", "left", "right"]}
    >
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <Header count={rows.length} onBack={() => navigation.goBack()} />

        {/* Guest nudge */}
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
              You’re in <Text style={{ fontWeight: "700" }}>Guest Mode</Text>. Create an
              account in Profile to sync saved outfits across devices.
            </Text>
          </View>
        ) : null}

        {/* Controls */}
        <View style={{ paddingHorizontal: H_PAD, paddingTop: theme.spacing(1.5) }}>
          <TextInput
            placeholder="Search by name or tag…"
            placeholderTextColor={theme.colors.textSecondary}
            value={search}
            onChangeText={setSearch}
            style={{
              backgroundColor: theme.colors.cardBackground,
              color: theme.colors.textPrimary,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: withAlpha(theme.colors.muted, 0.25),
            }}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingVertical: theme.spacing(1) }}
            style={{ marginTop: theme.spacing(1) }}
          >
            {/* Season chips */}
            {seasons.map((s) => {
              const active = season === s;
              return (
                <TouchableOpacity
                  key={s}
                  onPress={() => setSeason(s)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: active
                      ? withAlpha(theme.colors.primary, 0.18)
                      : withAlpha(theme.colors.muted, 0.12),
                  }}
                >
                  <Text
                    style={[
                      theme.textStyles.small,
                      {
                        color: active ? theme.colors.textPrimary : theme.colors.textSecondary,
                        fontWeight: active ? "700" : "500",
                      },
                    ]}
                  >
                    {s}
                  </Text>
                </TouchableOpacity>
              );
            })}

            {/* Tag chips */}
            {allTags.slice(0, 12).map((t) => {
              const active = selectedTags.includes(t);
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() =>
                    setSelectedTags((prev) =>
                      active ? prev.filter((x) => x !== t) : [...prev, t]
                    )
                  }
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: active
                      ? withAlpha(theme.colors.primary, 0.18)
                      : withAlpha(theme.colors.info, 0.15),
                  }}
                >
                  <Text
                    style={[
                      theme.textStyles.small,
                      {
                        color: active ? theme.colors.textPrimary : theme.colors.textSecondary,
                        fontWeight: active ? "700" : "500",
                      },
                    ]}
                  >
                    #{t}
                  </Text>
                </TouchableOpacity>
              );
            })}

            {/* Sort chips */}
            {(["createdAt", "confidence", "name"] as SortKey[]).map((k) => {
              const active = sortKey === k;
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => setSortKey(k)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: active
                      ? withAlpha(theme.colors.primary, 0.18)
                      : withAlpha(theme.colors.muted, 0.12),
                  }}
                >
                  <Text
                    style={[
                      theme.textStyles.small,
                      {
                        color: active ? theme.colors.textPrimary : theme.colors.textSecondary,
                        fontWeight: active ? "700" : "500",
                      },
                    ]}
                  >
                    {`sort:${k}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* List */}
        <FlatList
          data={visible}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          numColumns={numColumns}
          extraData={selectedIds}
          contentContainerStyle={{
            paddingHorizontal: H_PAD,
            paddingTop: theme.spacing(1.5),
            paddingBottom: (insets.bottom ?? 0) + (selectedIds.length > 0 ? 132 : 24),
            rowGap: gap,
            flexGrow: 1,
          }}
          columnWrapperStyle={
            numColumns > 1 ? { justifyContent: "space-between", columnGap: gap } : undefined
          }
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
                <Text
                  style={[
                    theme.textStyles.h2,
                    { color: theme.colors.textPrimary, fontWeight: "700" },
                  ]}
                >
                  No saved outfits yet
                </Text>
                <Text
                  style={[
                    theme.textStyles.small,
                    {
                      color: theme.colors.textSecondary,
                      textAlign: "center",
                      marginBottom: theme.spacing(1),
                    },
                  ]}
                >
                  Save your favorite looks to find them faster later.
                </Text>
                <PrimaryButton
                  label="Go to Wardrobe"
                  onPress={() => navigation.navigate("Wardrobe" as never)}
                />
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
          ListFooterComponent={Footer}
          onEndReached={fetchMore}
          onEndReachedThreshold={0.4}
          showsVerticalScrollIndicator={false}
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
              paddingBottom: (insets.bottom ?? 0) + theme.spacing(1.5),
              backgroundColor: theme.colors.white,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: withAlpha(theme.colors.muted, 0.4),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text
              style={[
                theme.textStyles.body,
                { color: theme.colors.danger, fontWeight: "700" },
              ]}
            >
              {selectedIds.length} selected
            </Text>
            <DangerButton label="Remove Selected" onPress={handleDeleteSelected} />
          </View>
        )}
      </View>

      {/* Edit Modal */}
      <Modal
        animationType="slide"
        visible={editOpen}
        onRequestClose={() => setEditOpen(false)}
        transparent
      >
        <KeyboardAvoidingView
          behavior={Platform.select({ ios: "padding", android: undefined })}
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(0,0,0,0.6)",
          }}
        >
          <View
            style={{
              backgroundColor: theme.colors.cardBackground,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              padding: 16,
              gap: 10,
              borderTopWidth: 1,
              borderColor: withAlpha(theme.colors.muted, 0.25),
            }}
          >
            <Text
              style={{
                ...theme.textStyles.h3,
                color: theme.colors.textPrimary,
                fontWeight: "800",
                marginBottom: 6,
              }}
            >
              Edit Outfit
            </Text>

            <Text style={{ ...theme.textStyles.small, color: theme.colors.textSecondary }}>
              Name
            </Text>
            <TextInput
              value={editName}
              onChangeText={setEditName}
              placeholder="Outfit name"
              placeholderTextColor={theme.colors.textSecondary}
              style={{
                backgroundColor: theme.colors.background,
                color: theme.colors.textPrimary,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: withAlpha(theme.colors.muted, 0.25),
              }}
            />

            <Text style={{ ...theme.textStyles.small, color: theme.colors.textSecondary }}>
              Tags (comma separated)
            </Text>
            <TextInput
              value={editTags}
              onChangeText={setEditTags}
              placeholder="streetwear, brunch, interview"
              placeholderTextColor={theme.colors.textSecondary}
              autoCapitalize="none"
              style={{
                backgroundColor: theme.colors.background,
                color: theme.colors.textPrimary,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: withAlpha(theme.colors.muted, 0.25),
              }}
            />

            <Text style={{ ...theme.textStyles.small, color: theme.colors.textSecondary }}>
              Season
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
              {seasons.map((s) => (
                <TouchableOpacity
                  key={s}
                  onPress={() => setEditSeason(s)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor:
                      editSeason === s
                        ? withAlpha(theme.colors.primary, 0.18)
                        : withAlpha(theme.colors.muted, 0.12),
                  }}
                >
                  <Text
                    style={[
                      theme.textStyles.small,
                      {
                        color:
                          editSeason === s
                            ? theme.colors.textPrimary
                            : theme.colors.textSecondary,
                        fontWeight: editSeason === s ? "700" : "500",
                      },
                    ]}
                  >
                    {s}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
              <TouchableOpacity
                onPress={() => setEditOpen(false)}
                style={{
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 12,
                  borderRadius: 10,
                  backgroundColor: withAlpha(theme.colors.muted, 0.12),
                }}
              >
                <Text style={[theme.textStyles.body, { color: theme.colors.textPrimary }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveEdit}
                disabled={savingEdit}
                style={{
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 12,
                  borderRadius: 10,
                  backgroundColor: withAlpha(theme.colors.primary, 0.18),
                }}
              >
                <Text style={[theme.textStyles.body, { color: theme.colors.textPrimary }]}>
                  {savingEdit ? "Saving…" : "Save"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
