// src/screens/CalendarOutfitPlannerScreen.tsx
import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  StatusBar,
  Modal,
  Image,
  TextInput,
  SectionList,
  Switch,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
} from "react-native";
import type { ImageStyle, ViewStyle, TextStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Calendar, DateData } from "react-native-calendars";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";

import { auth, db } from "../firebase.ts";
import {
  collection,
  getDocs,
  setDoc,
  doc,
  getDoc,
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";

import { FREE_LIMITS } from "../utils/proLimits.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";

// Outfit engine
import {
  WardrobeItem,
  WardrobeItemWithScore,
  suggestOutfits,
} from "../utils/matching.ts";

// ✅ Import storage utils as a namespace (works for both named/default)
import * as StorageUtil from "../utils/storage.ts";

// RevenueCat thin wrappers
import {
  ensureConfigured,
  getCustomerInfo as rcGetCustomerInfo,
  addCustomerInfoUpdateListener,
} from "../utils/purchases.ts";

const screenWidth = Dimensions.get("window").width;
const isTablet = screenWidth >= 768;

/** Local calendar day object type compatible with react-native-calendars */
type CalDateObject = {
  dateString: string;
  day: number;
  month: number;
  year: number;
  timestamp?: number;
};

type DayComponentProps = {
  date: CalDateObject;
  state: "disabled" | "today" | "current";
  marking?: any;
  onPress?: () => void;
};

type RouteParams = {
  onProUpgrade?: () => void;
};

type PlannedOutfitDoc = {
  items: WardrobeItemWithScore[];
  date: string; // YYYY-MM-DD
  photoUrl?: string | null;
  notes?: string | null;
};

type ViewMode = "MONTH" | "WEEK" | "AGENDA";
type FilterMode = "ALL" | "WORN" | "PLANNED";

/* --------------------------- Color helper --------------------------- */
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* --------------------------- Date helpers --------------------------- */
function toDateKey(d: Date) {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function fromKey(key: string) {
  const [y, m, d] = key.split("-").map((x) => parseInt(x, 10));
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}
function startOfMonthLocal(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}
function endExclusiveNextMonthLocal(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0);
}
function startOfWeekLocal(d: Date) {
  // Sunday start
  const w = d.getDay();
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - w);
  start.setHours(0, 0, 0, 0);
  return start;
}
function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 0, 0, 0, 0);
}
function isOnOrBefore(a: Date, b: Date) {
  return a.getTime() <= b.getTime();
}
function isAfter(a: Date, b: Date) {
  return a.getTime() > b.getTime();
}
function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/* -------------------- Image helpers (multi-photo) ------------------- */
function getItemImageUrl(item: any): string | undefined {
  if (!item) return undefined;
  return (
    item.imageUrl ||
    item.photoUrl ||
    item.thumbnailUrl ||
    item.uri ||
    item.url ||
    (Array.isArray(item.images) ? item.images[0] : undefined) ||
    undefined
  );
}

/** All image urls for a planned day: [photoUrl, ...items] (deduped) */
function getAllDocImages(
  doc: { photoUrl?: string | null; items?: any[] } | null | undefined
): string[] {
  if (!doc) return [];
  const urls: string[] = [];
  if (doc.photoUrl) urls.push(doc.photoUrl);
  (doc.items || []).forEach((it) => {
    const u = getItemImageUrl(it);
    if (u) urls.push(u);
  });
  // de-dupe while preserving order
  return Array.from(new Set(urls));
}

/* -------------------- Robust upload wrapper -------------------- */
async function uploadImage(localUri: string, storagePath: string): Promise<string> {
  const candidate =
    (StorageUtil as any).uploadImageAsync ||
    (StorageUtil as any).default;

  if (typeof candidate !== "function") {
    throw new Error(
      "utils/storage.ts must export a function `uploadImageAsync(localUri, storagePath)` or default export a function. Neither was found."
    );
  }
  return await candidate(localUri, storagePath);
}

/* =================================================================== */

export default function CalendarOutfitPlannerScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const uid = auth.currentUser?.uid;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { onProUpgrade } = (route.params || {}) as RouteParams;

  // View / Filters
  const [viewMode, setViewMode] = useState<ViewMode>("MONTH");
  const [filterMode, setFilterMode] = useState<FilterMode>("ALL");
  const [hideEmptyDays, setHideEmptyDays] = useState<boolean>(false);

  // Anchors
  const [visibleMonth, setVisibleMonth] = useState<Date>(startOfMonthLocal(new Date()));
  const [weekAnchor, setWeekAnchor] = useState<Date>(startOfWeekLocal(new Date()));

  // Selection
  const [selectedDate, setSelectedDate] = useState<string>(""); // YYYY-MM-DD

  // Data
  const [plannedOutfits, setPlannedOutfits] = useState<Record<string, PlannedOutfitDoc>>({});
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [suggestion, setSuggestion] = useState<WardrobeItemWithScore[] | null>(null);
  const [loading, setLoading] = useState(false);

  // Pro
  const [isPro, setIsPro] = useState(false);
  const [initializing, setInitializing] = useState(true);

  // Modal
  const [dayModalVisible, setDayModalVisible] = useState(false);

  /* --------------------- RevenueCat / Pro status -------------------- */
  const fetchProStatus = useCallback(async () => {
    try {
      ensureConfigured();
      const info = await rcGetCustomerInfo();
      const pro = !!info?.entitlements?.active?.["Pro"];
      setIsPro(pro);
      if (pro && typeof onProUpgrade === "function") {
        try {
          onProUpgrade();
        } catch {}
      }
    } catch {
      setIsPro(false);
    } finally {
      setInitializing(false);
    }
  }, [onProUpgrade]);

  useEffect(() => {
    ensureConfigured();
    let removeUnsub: undefined | (() => void);
    try {
      const maybe = addCustomerInfoUpdateListener((info) => {
        const pro = !!info?.entitlements?.active?.["Pro"];
        setIsPro(pro);
        if (pro && typeof onProUpgrade === "function") {
          try {
            onProUpgrade();
          } catch {}
        }
      });
      if (typeof maybe === "function") removeUnsub = maybe;
    } catch {}
  }, [onProUpgrade]);

  useEffect(() => {
    fetchProStatus();
  }, [fetchProStatus]);

  /* ------------------------- Firestore: plans ----------------------- */
  const loadPlans = useCallback(() => {
    if (!uid) return undefined;
    const plansRef = collection(db, "users", uid, "plannedOutfits");
    const qy = query(plansRef, orderBy("date", "asc"));
    const unsub = onSnapshot(
      qy,
      (snap) => {
        const plans: Record<string, PlannedOutfitDoc> = {};
        snap.forEach((docSnap) => {
          const data = docSnap.data() as any;
          plans[docSnap.id] = {
            items: Array.isArray(data.items) ? data.items : [],
            date: data.date || docSnap.id,
            photoUrl: data.photoUrl ?? null,
            notes: data.notes ?? null,
          };
        });
        setPlannedOutfits(plans);
      },
      (err) => {
        console.error("plannedOutfits snapshot error:", err);
      }
    );
    return unsub;
  }, [uid]);

  useEffect(() => {
    const cleanup = loadPlans();
    return () => {
      if (typeof cleanup === "function") cleanup();
    };
  }, [loadPlans, isPro]);

  /* -------------------------- Firestore: wardrobe ------------------- */
  useEffect(() => {
    if (!uid) return;
    (async () => {
      const wardSnap = await getDocs(collection(db, "users", uid, "wardrobeItems"));
      // ✅ always have a stable id; prefer stored id, else Firestore doc id
      const items: WardrobeItem[] = wardSnap.docs.map((d) => {
        const data = d.data() as any;
        return { ...data, id: data?.id ?? d.id } as WardrobeItem;
      });
      setWardrobe(items);
    })();
  }, [uid, isPro]);

  /* ------------------------------ Caps ------------------------------ */
  const plannedCount = Object.keys(plannedOutfits).length;
  const atFreeLimit = !isPro && plannedCount >= FREE_LIMITS.planner;

  const canPlanMore = useMemo(() => {
    return (
      isPro ||
      plannedCount < FREE_LIMITS.planner ||
      (!!selectedDate && !!plannedOutfits[selectedDate]) // can modify existing at cap
    );
  }, [isPro, plannedCount, selectedDate, plannedOutfits]);

  /* ---------------------------- Filters ----------------------------- */
  const today = useMemo(() => {
    const n = new Date();
    n.setHours(0, 0, 0, 0);
    return n;
  }, []);

  function passesFilter(dateKey: string) {
    if (filterMode === "ALL") return true;
    const d = fromKey(dateKey);
    if (filterMode === "WORN") {
      return isOnOrBefore(d, today);
    }
    // PLANNED
    return isAfter(d, today);
  }

  /* ----------------------- Suggest / Save / Remove ------------------ */
  const handleSuggestOutfit = async () => {
    if (!uid) return;
    setLoading(true);
    try {
      // If no date is selected, default to today and open the modal
      if (!selectedDate) {
        const todayKey = toDateKey(new Date());
        setSelectedDate(todayKey);
        setDayModalVisible(true);
      } else if (!dayModalVisible) {
        setDayModalVisible(true);
      }

      const userRef = doc(db, "users", uid);
      const userSnap = await getDoc(userRef);
      const skinTone = userSnap.exists() ? userSnap.data().skinTone || "Medium" : "Medium";
      const bodyType = userSnap.exists() ? userSnap.data().bodyType || "Athletic" : "Athletic";

      if (!wardrobe.length) {
        Alert.alert("No items", "Add wardrobe items first to get suggestions.");
        return;
      }

      // ✅ Normalize IDs to be safe
      const normalized = wardrobe.map((w, idx) => ({
        ...w,
        id:
          (w as any).id ??
          (w as any).uuid ??
          (w as any)._id ??
          (w as any).key ??
          `${w.category ?? "item"}-${w.color ?? "unknown"}-${idx}`,
      })) as WardrobeItem[];

      const results = await suggestOutfits(normalized, skinTone, bodyType);
      if (results?.[0]) {
        setSuggestion(results[0]);
      } else {
        Alert.alert("No outfits available", "Add more wardrobe items for better suggestions.");
      }
    } catch (err) {
      Alert.alert("Error", "Failed to generate outfit suggestion.");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveOutfit = async () => {
    if (!uid || !suggestion || !selectedDate) return;

    if (!isPro && !plannedOutfits[selectedDate] && plannedCount >= FREE_LIMITS.planner) {
      Alert.alert(
        "Upgrade Required",
        `Free accounts can only plan ${FREE_LIMITS.planner} outfit events. Go Pro to unlock unlimited calendar planning!`,
        [
          {
            text: "Go Pro",
            onPress: () =>
              navigation.navigate("Subscription", {
                onProUpgrade: fetchProStatus,
              }),
          },
          { text: "Cancel", style: "cancel" },
        ]
      );
      return;
    }

    try {
      const ref = doc(db, "users", uid, "plannedOutfits", selectedDate);
      await setDoc(ref, {
        items: suggestion,
        date: selectedDate,
        photoUrl: plannedOutfits[selectedDate]?.photoUrl ?? null,
        notes: plannedOutfits[selectedDate]?.notes ?? null,
      });
      Alert.alert("Saved!", `Outfit saved for ${selectedDate}`);
      setSuggestion(null);
    } catch (err) {
      Alert.alert("Error", "Failed to save planned outfit.");
    }
  };

  const handleRemovePlanned = async () => {
    if (!uid || !selectedDate || !plannedOutfits[selectedDate]) return;
    try {
      await deleteDoc(doc(db, "users", uid, "plannedOutfits", selectedDate));
      Alert.alert("Removed", `Removed planned outfit for ${selectedDate}`);
      if (suggestion) setSuggestion(null);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to remove planned outfit.");
    }
  };

  /* --------------------------- Photo / Notes ------------------------ */
  const attachPhotoForSelected = async () => {
    if (!uid || !selectedDate) return;
    const ImagePicker = await import("expo-image-picker");
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") {
      Alert.alert("Permission needed", "Allow photo library access to continue.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
      allowsEditing: true,
    });
    if (res.canceled) return;
    const uri = res.assets?.[0]?.uri;
    if (!uri) return;

    try {
      const storagePath = `users/${uid}/plannedOutfitsPhotos/${selectedDate}.jpg`;
      const downloadUrl = await uploadImage(uri, storagePath);
      const ref = doc(db, "users", uid, "plannedOutfits", selectedDate);
      const existing = plannedOutfits[selectedDate];
      await setDoc(
        ref,
        {
          items: existing?.items ?? suggestion ?? [],
          date: selectedDate,
          photoUrl: downloadUrl,
          notes: existing?.notes ?? null,
        },
        { merge: true }
      );
      Alert.alert("Uploaded", "Photo attached to this day.");
    } catch (e) {
      console.error("attachPhotoForSelected error", e);
      Alert.alert("Error", "Could not upload photo.");
    }
  };

  const saveNotesForSelected = async (text: string) => {
    if (!uid || !selectedDate) return;
    try {
      const ref = doc(db, "users", uid, "plannedOutfits", selectedDate);
      const existing = plannedOutfits[selectedDate];
      await setDoc(
        ref,
        {
          items: existing?.items ?? suggestion ?? [],
          date: selectedDate,
          photoUrl: existing?.photoUrl ?? null,
          notes: text ?? null,
        },
        { merge: true }
      );
    } catch (e) {
      console.error("saveNotesForSelected error", e);
      Alert.alert("Error", "Could not save notes.");
    }
  };

  /* ------------------------- Marked Dates --------------------------- */
  const markedDates: Record<string, any> = useMemo(() => {
    const marks: Record<string, any> = {};
    Object.keys(plannedOutfits).forEach((date) => {
      if (!passesFilter(date)) return;
      marks[date] = {
        ...(marks[date] || {}),
        marked: true,
        dotColor: t.colors.primary,
      };
    });
    if (selectedDate) {
      marks[selectedDate] = {
        ...(marks[selectedDate] || {}),
        selected: true,
        selectedColor: t.colors.primary,
      };
    }
    return marks;
  }, [plannedOutfits, selectedDate, t.colors.primary, filterMode]);

  /* ----------------------------- UI Bits --------------------------- */
  const BackButton = () => (
    <TouchableOpacity
      style={[
        styles.backButtonBase,
        { backgroundColor: t.colors.white },
        isTablet && styles.backButtonTablet,
      ]}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      accessibilityRole="button"
      accessibilityLabel="Go back"
    >
      <Ionicons name="arrow-back" size={isTablet ? 38 : 28} color={t.colors.textPrimary} />
    </TouchableOpacity>
  );

  const renderOutfitItem = ({ item }: { item: WardrobeItemWithScore }) => (
    <View
      style={[
        styles.outfitItem,
        {
          backgroundColor: withAlpha(t.colors.info, 0.12),
          borderColor: withAlpha(t.colors.muted, 0.2),
        },
      ]}
    >
      <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>
        • {item.category} – {item.color}
      </Text>
      {item.score != null && (
        <Text style={[t.textStyles.small, { color: t.colors.textSecondary }]}>
          Match Score: {(item.score * 100).toFixed(1)}%
        </Text>
      )}
    </View>
  );

  // Safe key extractor everywhere
  const keyOf = (i: any, idx: number) =>
    i?.id ?? i?.itemId ?? i?.uuid ?? i?._id ?? `${i?.category ?? "item"}-${i?.color ?? "x"}-${idx}`;

  /* --------------------------- View headers ------------------------- */
  const monthLabel = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
    return formatter.format(visibleMonth);
  }, [visibleMonth]);

  const handlePrev = () => {
    if (viewMode === "MONTH") {
      const prev = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1);
      setVisibleMonth(prev);
    } else if (viewMode === "WEEK") {
      const prevWeek = addDays(weekAnchor, -7);
      setWeekAnchor(prevWeek);
      setVisibleMonth(startOfMonthLocal(prevWeek));
    }
  };

  const handleNext = () => {
    if (viewMode === "MONTH") {
      const next = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1);
      setVisibleMonth(next);
    } else if (viewMode === "WEEK") {
      const nextWeek = addDays(weekAnchor, 7);
      setWeekAnchor(nextWeek);
      setVisibleMonth(startOfMonthLocal(nextWeek));
    }
  };

  const ViewTabs = () => (
    <View style={styles.tabsRow}>
      {(["MONTH", "WEEK", "AGENDA"] as ViewMode[]).map((m) => (
        <TouchableOpacity
          key={m}
          style={[styles.tabBtn, viewMode === m && styles.tabBtnActive]}
          onPress={() => setViewMode(m)}
        >
          <Text style={[styles.tabText, viewMode === m && styles.tabTextActive]}>
            {m === "MONTH" ? "Month" : m === "WEEK" ? "Week" : "Agenda"}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const FilterBar = () => (
    <View style={styles.filterRow}>
      {(["ALL", "WORN", "PLANNED"] as FilterMode[]).map((f) => (
        <TouchableOpacity
          key={f}
          style={[styles.filterBtn, filterMode === f && styles.filterBtnActive]}
          onPress={() => setFilterMode(f)}
        >
          <Text style={[styles.filterText, filterMode === f && styles.filterTextActive]}>
            {f === "ALL" ? "All" : f === "WORN" ? "Worn" : "Planned"}
          </Text>
        </TouchableOpacity>
      ))}
      <View style={styles.hideEmptyRow}>
        <Text style={styles.hideEmptyLabel}>Hide empty days</Text>
        <Switch value={hideEmptyDays} onValueChange={setHideEmptyDays} />
      </View>
    </View>
  );

  /* ----------------------------- Agenda ---------------------------- */
  const agendaSections = useMemo(() => {
    const start = startOfMonthLocal(visibleMonth);
    const end = endExclusiveNextMonthLocal(visibleMonth);

    const sections: { title: string; data: PlannedOutfitDoc[] }[] = [];
    let cursor = new Date(start);
    while (cursor < end) {
      const key = toDateKey(cursor);
      const docForDay = plannedOutfits[key];
      const pass = passesFilter(key);
      if (docForDay && pass) {
        const title = new Intl.DateTimeFormat(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
        }).format(cursor);
        sections.push({ title, data: [docForDay] });
      }
      cursor = addDays(cursor, 1);
    }
    return sections;
  }, [plannedOutfits, visibleMonth, filterMode]);

  const AgendaList = () => (
    <SectionList
      sections={agendaSections}
      keyExtractor={(item) => item.date}
      contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24 + insets.bottom }}
      renderSectionHeader={({ section }) => (
        <Text style={styles.agendaHeader}>{section.title}</Text>
      )}
      renderItem={({ item }) => {
        const imgs = getAllDocImages(item);
        const four = imgs.slice(0, 4);
        return (
          <View style={styles.agendaRow}>
            {imgs.length <= 1 ? (
              <Image
                source={{ uri: imgs[0] }}
                style={styles.agendaImage as ImageStyle}
                resizeMode="cover"
              />
            ) : (
              <View
                style={[
                  styles.agendaImage as ImageStyle,
                  { overflow: "hidden", flexDirection: "row", flexWrap: "wrap" },
                ]}
              >
                {four.map((u, i) => (
                  <Image
                    key={u + i}
                    source={{ uri: u }}
                    style={{ width: "50%", height: "50%" } as ImageStyle}
                    resizeMode="cover"
                  />
                ))}
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.agendaTitle} numberOfLines={2}>
                {item.items?.map((w) => w.category).join(", ") || "Planned outfit"}
              </Text>
              {!!item.notes && <Text style={styles.agendaNotes}>Notes: {item.notes}</Text>}
              <View style={styles.agendaActions}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => {
                    setSelectedDate(item.date);
                    setDayModalVisible(true);
                  }}
                >
                  <Text style={styles.actionText}>Open Day</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.removeBtn]}
                  onPress={async () => {
                    setSelectedDate(item.date);
                    await handleRemovePlanned();
                  }}
                >
                  <Text style={[styles.actionText, styles.removeText]}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        );
      }}
      ListEmptyComponent={
        <View style={{ paddingTop: 24 }}>
          <Text style={[styles.emptyText, { textAlign: "center" }]}>
            No outfits match this filter for this month.
          </Text>
        </View>
      }
    />
  );

  /* ----------------------------- Week ------------------------------ */
  const WeekStrip = () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekAnchor, i));
    return (
      <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
        <View style={styles.weekHeader}>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <Text key={d} style={styles.weekHeaderText}>
              {d}
            </Text>
          ))}
        </View>
        <View style={[styles.weekRow, { gap: 8 }]}>
          {days.map((d) => {
            const key = toDateKey(d);
            const pass = passesFilter(key);
            const hasPlan = !!plannedOutfits[key];
            if (hideEmptyDays && (!hasPlan || !pass)) {
              return <View key={key} style={{ flex: 1 }} />;
            }
            const isToday = sameDay(d, new Date());
            const isCurrentMonth = d.getMonth() === visibleMonth.getMonth();
            const imgs = pass && hasPlan ? getAllDocImages(plannedOutfits[key]) : [];
            const four = imgs.slice(0, 4);

            return (
              <TouchableOpacity
                key={key}
                style={{ flex: 1 }}
                activeOpacity={0.9}
                onPress={() => {
                  setSelectedDate(key);
                  setDayModalVisible(true);
                }}
              >
                <View
                  style={[
                    styles.weekTile,
                    { backgroundColor: t.colors.white, borderColor: "#E3E3E3" },
                    !isCurrentMonth && { opacity: 0.7 },
                    isToday && { borderColor: t.colors.textPrimary, borderWidth: 1 },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: t.colors.textPrimary,
                      marginBottom: 6,
                    }}
                  >
                    {d.getDate()}
                  </Text>

                  {imgs.length === 0 ? (
                    <View
                      style={{
                        width: "100%",
                        height: 52,
                        borderRadius: 6,
                        backgroundColor: "#F0F0F0",
                      }}
                    />
                  ) : imgs.length === 1 ? (
                    <Image
                      source={{ uri: imgs[0] }}
                      style={{ width: "100%", height: 52, borderRadius: 6 } as ImageStyle}
                      resizeMode="cover"
                    />
                  ) : (
                    <View
                      style={{
                        width: "100%",
                        height: 52,
                        borderRadius: 6,
                        overflow: "hidden",
                        flexDirection: "row",
                        flexWrap: "wrap",
                      }}
                    >
                      {four.map((u, i) => (
                        <Image
                          key={u + i}
                          source={{ uri: u }}
                          style={{ width: "50%", height: "50%" } as ImageStyle}
                          resizeMode="cover"
                        />
                      ))}
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {/* Spacer so bottom items don't hide behind navbar */}
        <View style={{ height: insets.bottom }} />
      </View>
    );
  };

  /* --------------------------- Month: custom day -------------------- */
  type RNDayProps = {
    date: CalDateObject;
    state: "disabled" | "today" | "current";
    marking?: any;
    onPress?: () => void;
  };

  const MonthDay = ({ date, state, marking }: RNDayProps) => {
    const key = date.dateString;
    const hasPlan = !!plannedOutfits[key];
    const pass = passesFilter(key);
    const imgs = pass && hasPlan ? getAllDocImages(plannedOutfits[key]) : [];
    const four = imgs.slice(0, 4);
    const isDisabled = state === "disabled";
    const isSelected = !!marking?.selected;
    const isToday = sameDay(fromKey(key), new Date());

    return (
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => {
          setSuggestion(null);
          setSelectedDate(key);
          setDayModalVisible(true);
        }}
        style={[
          styles.monthCell,
          isSelected && { backgroundColor: withAlpha("#111111", 0.08) },
          isDisabled && { opacity: 0.45 },
        ]}
      >
        <Text
          style={[
            styles.monthDayText,
            isToday && { color: t.colors.primary },
          ]}
        >
          {date.day}
        </Text>

        {imgs.length === 0 ? (
          <View style={styles.monthThumb} />
        ) : imgs.length === 1 ? (
          <Image
            source={{ uri: imgs[0] }}
            style={styles.monthThumb as ImageStyle}
            resizeMode="cover"
          />
        ) : (
          <View
            style={[
              styles.monthThumb as ImageStyle,
              styles.monthThumbGrid,
            ]}
          >
            {four.map((u, i) => (
              <Image
                key={u + i}
                source={{ uri: u }}
                style={{ width: "50%", height: "50%" } as ImageStyle}
                resizeMode="cover"
              />
            ))}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  /* ----------------------------- Day Modal -------------------------- */
  const DayModal = () => {
    if (!selectedDate) return null;
    const existing = plannedOutfits[selectedDate] || null;
    const allImages = getAllDocImages(existing);
    return (
      <Modal
        visible={dayModalVisible}
        animationType="slide"
        onRequestClose={() => setDayModalVisible(false)}
        transparent
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: 20 + insets.bottom }]}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : undefined}
              keyboardVerticalOffset={Platform.OS === "ios" ? 24 : 0}
            >
              <ScrollView
                contentContainerStyle={{ paddingBottom: 32 }}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>
                    {new Intl.DateTimeFormat(undefined, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    }).format(fromKey(selectedDate))}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setDayModalVisible(false)}
                    style={styles.modalCloseBtn}
                  >
                    <Text style={styles.modalCloseText}>Close</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Planned outfit</Text>
                  {existing ? (
                    <>
                      {/* Horizontal gallery of ALL images for the day */}
                      <View style={{ marginBottom: 10 }}>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: 8 }}
                        >
                          {allImages.length > 0 ? (
                            allImages.map((u, idx) => (
                              <Image
                                key={u + idx}
                                source={{ uri: u }}
                                style={{ width: 96, height: 96, borderRadius: 10 } as ImageStyle}
                                resizeMode="cover"
                              />
                            ))
                          ) : (
                            <View
                              style={[
                                styles.modalImage as ImageStyle,
                                { width: 96, height: 96, backgroundColor: "#F0F0F0" },
                              ]}
                            />
                          )}
                        </ScrollView>

                        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                          <Text style={{ fontWeight: "700", color: t.colors.textPrimary, flex: 1 }}>
                            {existing.items?.map((w) => w.category).join(", ") || "Outfit"}
                          </Text>
                          {!!existing.items?.[0]?.score && (
                            <Text style={{ color: t.colors.textSecondary, marginLeft: 8 }}>
                              Top score: {((existing.items[0] as any).score * 100).toFixed(1)}%
                            </Text>
                          )}
                        </View>
                      </View>

                      <FlatList
                        data={existing.items}
                        keyExtractor={(i, idx) => keyOf(i, idx)}
                        renderItem={renderOutfitItem}
                        contentContainerStyle={{ paddingTop: 8 }}
                        showsVerticalScrollIndicator={false}
                      />

                      <View style={{ marginTop: 8 }}>
                        <Text style={[styles.sectionTitle, { marginBottom: 6 }]}>Notes</Text>
                        <TextInput
                          placeholder="Add notes..."
                          placeholderTextColor={"#667085"}
                          defaultValue={existing.notes ?? ""}
                          multiline
                          style={styles.notesInput}
                          returnKeyType="done"
                          blurOnSubmit
                          onSubmitEditing={(e) => saveNotesForSelected(e.nativeEvent.text)}
                          onEndEditing={(e) => saveNotesForSelected(e.nativeEvent.text)}
                        />
                      </View>

                      <View style={styles.outfitActions}>
                        <SecondaryButton
                          title="Add/Replace Photo"
                          onPress={attachPhotoForSelected}
                        />
                        <SecondaryButton
                          title="Remove"
                          onPress={handleRemovePlanned}
                          style={{
                            backgroundColor: withAlpha(t.colors.danger, 0.12),
                            borderColor: withAlpha(t.colors.danger, 0.4),
                          }}
                          textStyle={{ color: t.colors.danger, fontWeight: "700" }}
                        />
                      </View>
                    </>
                  ) : suggestion ? (
                    <>
                      <FlatList
                        data={suggestion}
                        keyExtractor={(i, idx) => keyOf(i, idx)}
                        renderItem={renderOutfitItem}
                        contentContainerStyle={{ paddingTop: 8 }}
                        showsVerticalScrollIndicator={false}
                      />
                      <PrimaryButton
                        title={canPlanMore ? "Save Outfit" : "Go Pro for More"}
                        onPress={handleSaveOutfit}
                        disabled={loading || !canPlanMore}
                        style={{ marginTop: 8 }}
                      />
                    </>
                  ) : (
                    <>
                      <Text style={styles.emptyText}>No outfit planned for this day.</Text>
                      <PrimaryButton
                        title={loading ? "Suggesting…" : "Suggest Outfit"}
                        onPress={handleSuggestOutfit}
                        disabled={loading}
                        style={{ marginTop: 8 }}
                      />
                    </>
                  )}
                  {loading && (
                    <ActivityIndicator style={{ marginTop: 8 }} color={t.colors.primary} />
                  )}
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </View>
      </Modal>
    );
  };

  /* ------------------------------ Early UI -------------------------- */
  if (initializing) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.background, alignItems: "center", justifyContent: "center" }}
        edges={["top", "left", "right", "bottom"]}
      >
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={t.colors.primary} />
      </SafeAreaView>
    );
  }

  const plannedForSelected = selectedDate ? plannedOutfits[selectedDate] : null;

  /* ------------------------------ Render ---------------------------- */
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right", "bottom"]}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: t.colors.background, paddingBottom: insets.bottom }}>
        <BackButton />

        <Text
          style={[
            t.textStyles.h2,
            {
              textAlign: "center",
              marginVertical: isTablet ? t.spacing(2) : t.spacing(1.5),
              marginTop: isTablet ? t.spacing(6) : t.spacing(4),
              color: t.colors.textPrimary,
              fontWeight: "700",
            },
          ]}
        >
          Outfit Calendar
        </Text>

        {/* Top nav + tabs */}
        <View style={styles.headerBar}>
          <TouchableOpacity style={styles.navBtn} onPress={handlePrev}>
            <Text style={styles.navBtnText}>‹</Text>
          </TouchableOpacity>

          <View style={{ alignItems: "center" }}>
            <Text style={styles.monthLabel}>{monthLabel}</Text>
            <Text style={styles.subLabel}>
              {viewMode === "MONTH"
                ? "Month view"
                : viewMode === "WEEK"
                ? `Week of ${new Intl.DateTimeFormat(undefined, {
                    month: "short",
                    day: "numeric",
                  }).format(weekAnchor)}`
                : "Agenda"}
            </Text>
          </View>

          <TouchableOpacity style={styles.navBtn} onPress={handleNext}>
            <Text style={styles.navBtnText}>›</Text>
          </TouchableOpacity>
        </View>

        <ViewTabs />
        <FilterBar />

        {/* Pro status / cap */}
        <View style={{ alignItems: "center", marginBottom: isTablet ? 10 : 8 }}>
          <Text style={[t.textStyles.small, { color: t.colors.textSecondary }]}>
            {isPro
              ? "Unlimited calendar planning with Pro!"
              : `${Object.keys(plannedOutfits).length} / ${FREE_LIMITS.planner} planned events`}
          </Text>
          {!isPro && atFreeLimit && (
            <PrimaryButton
              title="Go Pro for Unlimited Events"
              onPress={() =>
                navigation.navigate("Subscription", {
                  onProUpgrade: fetchProStatus,
                })
              }
              style={{
                marginTop: t.spacing(1),
                paddingHorizontal: isTablet ? t.spacing(5) : t.spacing(3),
              }}
            />
          )}
        </View>

        {/* Main body */}
        {viewMode === "MONTH" ? (
          <View
            style={{
              marginHorizontal: isTablet ? t.spacing(2) : t.spacing(0),
              marginBottom: isTablet ? t.spacing(2) : t.spacing(2),
            }}
          >
            <Calendar
              // Keep markedDates for selection state; we render thumbnails via dayComponent
              markedDates={markedDates}
              current={toDateKey(visibleMonth)}
              onDayPress={(day: DateData) => {
                setSuggestion(null);
                setSelectedDate(day.dateString);
                setDayModalVisible(true);
              }}
              onMonthChange={(m: CalDateObject) => {
                const next = new Date(m.year, m.month - 1, 1);
                setVisibleMonth(next);
              }}
              style={{
                borderRadius: 12,
                backgroundColor: t.colors.white,
                overflow: "hidden",
              }}
              theme={{
                calendarBackground: t.colors.white,
                textSectionTitleColor: t.colors.textSecondary,
                monthTextColor: t.colors.textPrimary,
                dayTextColor: t.colors.textPrimary,
                selectedDayBackgroundColor: t.colors.primary,
                todayTextColor: t.colors.primary,
                arrowColor: t.colors.primary,
              }}
              // 🎯 Custom month day cell with collage thumbnails
              dayComponent={({
                date,
                state,
                marking,
              }: DayComponentProps) => <MonthDay date={date} state={state} marking={marking} />}
            />
          </View>
        ) : viewMode === "WEEK" ? (
          <WeekStrip />
        ) : (
          <AgendaList />
        )}

        {/* Inline day summary */}
        {selectedDate && !dayModalVisible && viewMode !== "AGENDA" && (
          <View style={{ paddingHorizontal: t.spacing(2), paddingBottom: t.spacing(3) + insets.bottom }}>
            <Text
              style={[
                t.textStyles.body,
                {
                  fontWeight: "700",
                  color: t.colors.textPrimary,
                  marginBottom: t.spacing(1),
                },
              ]}
            >
              Date: {selectedDate}
            </Text>

            {plannedForSelected ? (
              <>
                <Text
                  style={[
                    t.textStyles.body,
                    { color: t.colors.textSecondary, marginBottom: t.spacing(1), fontWeight: "600" },
                  ]}
                >
                  Planned Outfit:
                </Text>
                <FlatList
                  data={plannedForSelected.items}
                  keyExtractor={(item, idx) => keyOf(item, idx)}
                  renderItem={renderOutfitItem}
                  contentContainerStyle={{ paddingBottom: t.spacing(1) }}
                  showsVerticalScrollIndicator={false}
                />
                <View style={{ flexDirection: "row", gap: t.spacing(1), marginTop: t.spacing(1) }}>
                  <SecondaryButton
                    title="Suggest New"
                    onPress={() => {
                      setDayModalVisible(true);
                      handleSuggestOutfit();
                    }}
                    style={{ flex: 1 }}
                  />
                  <SecondaryButton
                    title="Remove Plan"
                    onPress={handleRemovePlanned}
                    style={{
                      flex: 1,
                      backgroundColor: withAlpha(t.colors.danger, 0.12),
                      borderColor: withAlpha(t.colors.danger, 0.4),
                    }}
                    textStyle={{ color: t.colors.danger, fontWeight: "700" }}
                  />
                </View>
              </>
            ) : suggestion ? (
              <>
                <Text
                  style={[
                    t.textStyles.body,
                    { color: t.colors.textSecondary, marginBottom: t.spacing(1), fontWeight: "600" },
                  ]}
                >
                  Suggested Outfit:
                </Text>
                <FlatList
                  data={suggestion}
                  keyExtractor={(item, idx) => keyOf(item, idx)}
                  renderItem={renderOutfitItem}
                  contentContainerStyle={{ paddingBottom: t.spacing(1) }}
                  showsVerticalScrollIndicator={false}
                />
                <PrimaryButton
                  title={canPlanMore ? "Save Outfit" : "Go Pro for More"}
                  onPress={handleSaveOutfit}
                  disabled={loading || !canPlanMore}
                  style={{ marginTop: t.spacing(1) }}
                />
              </>
            ) : (
              <PrimaryButton
                title={loading ? "Suggesting…" : "Suggest Outfit"}
                onPress={() => {
                  setDayModalVisible(true);
                  handleSuggestOutfit();
                }}
                disabled={loading}
              />
            )}

            {loading && (
              <ActivityIndicator style={{ marginTop: t.spacing(1) }} color={t.colors.primary} />
            )}
          </View>
        )}
      </View>

      {/* Full Day Modal (pictures, notes, actions) */}
      <DayModal />
    </SafeAreaView>
  );
}

/* -------------------------------- Styles ------------------------------- */

const styles = StyleSheet.create<{
  backButtonBase: ViewStyle;
  backButtonTablet: ViewStyle;

  headerBar: ViewStyle;
  navBtn: ViewStyle;
  navBtnText: TextStyle;
  monthLabel: TextStyle;
  subLabel: TextStyle;

  tabsRow: ViewStyle;
  tabBtn: ViewStyle;
  tabBtnActive: ViewStyle;
  tabText: TextStyle;
  tabTextActive: TextStyle;

  filterRow: ViewStyle;
  filterBtn: ViewStyle;
  filterBtnActive: ViewStyle;
  filterText: TextStyle;
  filterTextActive: TextStyle;
  hideEmptyRow: ViewStyle;
  hideEmptyLabel: TextStyle;

  outfitItem: ViewStyle;

  weekHeader: ViewStyle;
  weekHeaderText: TextStyle;
  weekRow: ViewStyle;
  weekTile: ViewStyle;

  // Month custom day
  monthCell: ViewStyle;
  monthDayText: TextStyle;
  monthThumb: ImageStyle;
  monthThumbGrid: ViewStyle;

  modalBackdrop: ViewStyle;
  modalSheet: ViewStyle;
  modalHeader: ViewStyle;
  modalTitle: TextStyle;
  modalCloseBtn: ViewStyle;
  modalCloseText: TextStyle;

  section: ViewStyle;
  sectionTitle: TextStyle;
  emptyText: TextStyle;

  outfitHeaderRow: ViewStyle;
  modalImage: ImageStyle;

  notesInput: TextStyle | ViewStyle;

  outfitActions: ViewStyle;

  agendaHeader: TextStyle;
  agendaRow: ViewStyle;
  agendaImage: ImageStyle;
  agendaTitle: TextStyle;
  agendaNotes: TextStyle;
  agendaActions: ViewStyle;

  actionBtn: ViewStyle;
  actionText: TextStyle;
  removeBtn: ViewStyle;
  removeText: TextStyle;
}>({
  backButtonBase: {
    position: "absolute",
    top: 12,
    left: 5,
    zIndex: 20,
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
  backButtonTablet: {
    top: 30,
    left: 28,
    padding: 12,
  },

  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 0,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E2E2E2",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FAFAFA",
  },
  navBtnText: { fontSize: 18, fontWeight: "600" },
  monthLabel: { fontSize: 18, fontWeight: "700" },
  subLabel: { fontSize: 12, color: "#666" },

  tabsRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  tabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    backgroundColor: "#FFF",
  },
  tabBtnActive: {
    backgroundColor: "#111",
    borderColor: "#111",
  },
  tabText: { fontWeight: "600", color: "#333" },
  tabTextActive: { color: "#FFF" },

  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 6,
    paddingTop: 6,
  },
  filterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    backgroundColor: "#FFF",
  },
  filterBtnActive: {
    backgroundColor: "#111",
    borderColor: "#111",
  },
  filterText: { fontSize: 12, fontWeight: "700", color: "#333" },
  filterTextActive: { color: "#FFF" },

  hideEmptyRow: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  hideEmptyLabel: { fontSize: 12, color: "#555", fontWeight: "600" },

  outfitItem: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },

  // Week
  weekHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  weekHeaderText: {
    flex: 1,
    textAlign: "center",
    fontSize: 12,
    color: "#666",
    fontWeight: "600",
  },
  weekRow: {
    flexDirection: "row",
    paddingHorizontal: 12,
  },
  weekTile: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 6,
    height: 84,
    borderRadius: 8,
    overflow: "hidden",
  },

  // Month custom day
  monthCell: {
    alignItems: "center",
    paddingVertical: 4,
  },
  monthDayText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#111",
    marginBottom: 4,
  },
  monthThumb: {
    width: 40,
    height: 40,
    borderRadius: 6,
    backgroundColor: "#F0F0F0",
    overflow: "hidden",
  },
  monthThumbGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  // Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.3)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#FFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 20, // final padding adjusted with insets in render
    maxHeight: "85%",
    flexShrink: 1,
    width: "100%",
    alignSelf: "stretch",
    overflow: "hidden",
  },
  modalHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: "#EEE",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  modalTitle: { fontSize: 18, fontWeight: "700" },
  modalCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#F4F4F4",
    borderRadius: 8,
  },
  modalCloseText: { fontWeight: "600" },

  section: { paddingHorizontal: 16, paddingTop: 14 },
  sectionTitle: { fontWeight: "700", fontSize: 14, marginBottom: 8 },
  emptyText: { color: "#777" },

  outfitHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  modalImage: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: "#F0F0F0",
  },

  // Notes input
  notesInput: {
    minHeight: 44,
    padding: 10,
    backgroundColor: "#FFFFFF",
    borderColor: "#E5E5E5",
    borderWidth: 1,
    borderRadius: 8,
    textAlignVertical: "top",
    color: "#111111",
    fontSize: 14,
  },

  outfitActions: { flexDirection: "row", gap: 10, marginTop: 10 },

  // Agenda
  agendaHeader: {
    paddingTop: 12,
    paddingBottom: 6,
    fontWeight: "800",
    color: "#333",
  },
  agendaRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
    alignItems: "flex-start",
  },
  agendaImage: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: "#F0F0F0",
  },
  agendaTitle: { fontWeight: "700", color: "#333" },
  agendaNotes: { color: "#555", marginTop: 2 },
  agendaActions: { flexDirection: "row", gap: 10 },

  // Buttons used in Agenda rows
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#F4F4F4",
  },
  actionText: { fontWeight: "600", fontSize: 12 },
  removeBtn: { backgroundColor: "#FFF0F0", borderWidth: 1, borderColor: "#FFD6D6" },
  removeText: { color: "#B00020" },
});
