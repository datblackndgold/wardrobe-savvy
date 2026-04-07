// src/screens/OutfitCalendarScreen.tsx
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import Toast from "react-native-toast-message";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { auth, db } from "../firebase.ts";
import { useTheme } from "../context/ThemeContext.tsx";

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  Timestamp,
  where,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import type { RootStackParamList } from "../navigation/types.ts";

type CalendarItemSnapshot = {
  id: string;
  imageUrl?: string;
  category?: string;
  color?: string;
  confidence?: number;
};

type OutfitCalendarEntry = {
  id: string;
  dateKey: string; // "YYYY-MM-DD"
  startAt: Timestamp;
  mood?: string;
  items: CalendarItemSnapshot[];
  tryOnCompositeUrl?: string;
  note?: string;
  createdAt?: Timestamp;
  notificationId?: string | null;
  reminderMinutes?: number;
};

type Nav = NativeStackNavigationProp<RootStackParamList, "CalendarPlanner">;
type RouteT = RouteProp<RootStackParamList, "CalendarPlanner">;

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function dateToKey(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * new Date("YYYY-MM-DD") parses UTC (can shift locally).
 * Parse manually into a LOCAL date (midday to avoid DST weirdness).
 */
function keyToLocalDate(key: string) {
  const [y, m, d] = key.split("-").map((x) => Number(x));
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}
function endOfMonthExclusive(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0);
}
function addMonths(d: Date, delta: number) {
  return new Date(d.getFullYear(), d.getMonth() + delta, 1, 12, 0, 0, 0);
}

function buildCalendarGrid(monthDate: Date) {
  const first = startOfMonth(monthDate);
  const startDayOfWeek = first.getDay(); // 0=Sun
  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - startDayOfWeek);

  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    days.push(d);
  }
  return days;
}

const TIME_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: "8:00 AM", minutes: 8 * 60 },
  { label: "12:00 PM", minutes: 12 * 60 },
  { label: "6:00 PM", minutes: 18 * 60 },
];

const REMINDER_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: "No reminder", minutes: 0 },
  { label: "30 min", minutes: 30 },
  { label: "60 min", minutes: 60 },
];

export default function OutfitCalendarScreen() {
  const t = useTheme();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteT>();

  const uid = auth.currentUser?.uid;

  // Theme keys that exist
  const TEXT = t.colors.textPrimary;
  const MUTED_TEXT = t.colors.textSecondary;
  const CARD_BG = t.colors.white;
  const BORDER = t.colors.border;
  const BG = t.colors.background;
  const PRIMARY = t.colors.primary;
  const MUTED = t.colors.muted;

  const [monthCursor, setMonthCursor] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1, 12, 0, 0, 0);
  });

  const [selectedKey, setSelectedKey] = useState<string>(() => dateToKey(new Date()));

  const [loading, setLoading] = useState(false);
  const [monthEntries, setMonthEntries] = useState<OutfitCalendarEntry[]>([]);

  // ✅ Preset received from Try-On / Suggestions / SavedOutfits
  const preset = route.params?.preset;

  // Scheduling UI state (only used when preset exists)
  const [schedTimeMin, setSchedTimeMin] = useState<number>(TIME_PRESETS[0].minutes);
  const [reminderMin, setReminderMin] = useState<number>(REMINDER_PRESETS[2].minutes);
  const [scheduling, setScheduling] = useState(false);

  const monthLabel = useMemo(() => {
    return monthCursor.toLocaleString(undefined, {
      month: "long",
      year: "numeric",
    });
  }, [monthCursor]);

  const gridDays = useMemo(() => buildCalendarGrid(monthCursor), [monthCursor]);

  const entriesByDateKey = useMemo(() => {
    const map: Record<string, OutfitCalendarEntry[]> = {};
    for (const e of monthEntries) {
      if (!map[e.dateKey]) map[e.dateKey] = [];
      map[e.dateKey].push(e);
    }
    Object.keys(map).forEach((k) => {
      map[k].sort((a, b) => a.startAt.toMillis() - b.startAt.toMillis());
    });
    return map;
  }, [monthEntries]);

  const selectedEntries = useMemo(() => {
    return entriesByDateKey[selectedKey] ?? [];
  }, [entriesByDateKey, selectedKey]);

  const fetchMonth = useCallback(async () => {
    if (!uid) return;
    setLoading(true);

    try {
      const start = startOfMonth(monthCursor);
      const end = endOfMonthExclusive(monthCursor);

      const ref = collection(db, "users", uid, "outfitCalendar");
      const qy = query(
        ref,
        where("startAt", ">=", Timestamp.fromDate(start)),
        where("startAt", "<", Timestamp.fromDate(end)),
        orderBy("startAt", "asc")
      );

      const snap = await getDocs(qy);

      const rows: OutfitCalendarEntry[] = snap.docs.map((d) => {
        const data = d.data() as any;

        const startAt: Timestamp =
          data?.startAt instanceof Timestamp ? data.startAt : Timestamp.now();

        return {
          id: d.id,
          dateKey: String(data?.dateKey || dateToKey(startAt.toDate())),
          startAt,
          mood: data?.mood,
          items: Array.isArray(data?.items) ? data.items : [],
          tryOnCompositeUrl: data?.tryOnCompositeUrl,
          note: data?.note,
          createdAt: data?.createdAt,
          notificationId: data?.notificationId ?? null,
          reminderMinutes: data?.reminderMinutes,
        };
      });

      setMonthEntries(rows);

      // Keep selection within the current month cursor
      const selectedLocal = keyToLocalDate(selectedKey);
      const inSameMonth =
        selectedLocal.getMonth() === monthCursor.getMonth() &&
        selectedLocal.getFullYear() === monthCursor.getFullYear();

      if (!inSameMonth) {
        setSelectedKey(
          dateToKey(new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1))
        );
      }
    } catch (e: any) {
      console.warn("[Calendar] fetchMonth failed:", e);
      Alert.alert("Calendar Error", e?.message || "Failed to load calendar entries.");
    } finally {
      setLoading(false);
    }
  }, [uid, monthCursor, selectedKey]);

  useEffect(() => {
    fetchMonth();
  }, [fetchMonth]);

  const handleDelete = useCallback(
    async (entry: OutfitCalendarEntry) => {
      if (!uid) return;

      Alert.alert("Delete entry?", "This will remove the outfit from your calendar.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              if (entry.notificationId) {
                try {
                  await Notifications.cancelScheduledNotificationAsync(entry.notificationId);
                } catch (e) {
                  console.warn("[Calendar] cancel notification failed:", e);
                }
              }

              await deleteDoc(doc(db, "users", uid, "outfitCalendar", entry.id));
              await fetchMonth();
            } catch (e: any) {
              console.warn("[Calendar] delete failed:", e);
              Alert.alert("Delete Failed", e?.message || "Could not delete the entry.");
            }
          },
        },
      ]);
    },
    [uid, fetchMonth]
  );

  const clearPreset = useCallback(() => {
    navigation.setParams({ preset: undefined } as any);
  }, [navigation]);

  const schedulePreset = useCallback(async () => {
    if (!uid || !preset) return;

    setScheduling(true);
    try {
      // Build start time from selected day + chosen time
      const day = keyToLocalDate(selectedKey);
      const hh = Math.floor(schedTimeMin / 60);
      const mm = schedTimeMin % 60;
      const startDate = new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        hh,
        mm,
        0,
        0
      );

      const startAt = Timestamp.fromDate(startDate);

      // Snapshot items for calendar doc
      const itemsSnap: CalendarItemSnapshot[] = Array.isArray((preset as any).items)
        ? (preset as any).items
            .map((it: any) => ({
              id: String(it?.id ?? ""),
              imageUrl: it?.imageUrl ?? it?.downloadUrl ?? undefined,
              category: it?.category ?? undefined,
              color: it?.color ?? undefined,
              confidence: typeof it?.confidence === "number" ? it.confidence : undefined,
            }))
            .filter((x: CalendarItemSnapshot) => !!x.id)
        : [];

      if (!itemsSnap.length) {
        Toast.show({
          type: "error",
          text1: "Preset has no items",
          text2: "Go back and try again.",
        });
        return;
      }

      // Optional local notification
      let notificationId: string | null = null;

      if (reminderMin > 0) {
        try {
          const perm = await Notifications.getPermissionsAsync();
          let granted = perm.status === "granted";

          if (!granted) {
            const req = await Notifications.requestPermissionsAsync();
            granted = req.status === "granted";
          }

          if (granted) {
            const triggerAt = new Date(startDate.getTime() - reminderMin * 60_000);
            const now = new Date();

            // schedule only if trigger is in the future (30s buffer)
            const diffMs = triggerAt.getTime() - now.getTime();
            const diffSeconds = Math.ceil(diffMs / 1000);

            if (diffSeconds > 30) {
              notificationId = await Notifications.scheduleNotificationAsync({
                content: {
                  title: "Outfit reminder",
                  body: (preset as any).mood
                    ? `Today’s vibe: ${(preset as any).mood}`
                    : "You have an outfit planned.",
                  data: { deepLink: "wardrobesavvy://calendar" },
                },
                // ✅ FIX: use enum value, not string literal
                trigger: {
                  type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
                  seconds: diffSeconds,
                  repeats: false,
                },
              });
            }
          }
        } catch (e) {
          console.warn("[Calendar] schedule notification failed:", e);
        }
      }

      // Save calendar entry
      const entryRef = doc(collection(db, "users", uid, "outfitCalendar"));

      await setDoc(entryRef, {
        uid,
        dateKey: selectedKey,
        startAt,
        mood: (preset as any).mood ?? null,
        note: (preset as any).note ?? null,
        items: itemsSnap,
        tryOnCompositeUrl: (preset as any).tryOnCompositeUrl ?? null,
        createdAt: serverTimestamp(),
        notificationId: notificationId ?? null,
        reminderMinutes: reminderMin,
      });

      Toast.show({
        type: "success",
        text1: "Scheduled!",
        text2: `${selectedKey} • ${
          TIME_PRESETS.find((x) => x.minutes === schedTimeMin)?.label ?? ""
        }`,
      });

      await fetchMonth();
      clearPreset();
    } catch (e: any) {
      console.warn("[Calendar] schedule preset failed:", e);
      Alert.alert("Schedule Failed", e?.message || "Could not schedule this outfit.");
    } finally {
      setScheduling(false);
    }
  }, [uid, preset, selectedKey, schedTimeMin, reminderMin, fetchMonth, clearPreset]);

  const renderDayCell = (d: Date) => {
    const key = dateToKey(d);
    const inMonth = d.getMonth() === monthCursor.getMonth();
    const isSelected = key === selectedKey;
    const count = entriesByDateKey[key]?.length ?? 0;

    return (
      <TouchableOpacity
        key={key}
        onPress={() => {
          setSelectedKey(key);
          if (!inMonth) {
            setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1, 12, 0, 0, 0));
          }
        }}
        style={[
          styles.dayCell,
          {
            borderColor: BORDER,
            backgroundColor: isSelected ? PRIMARY : CARD_BG,
            opacity: inMonth ? 1 : 0.35,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Select ${key}`}
      >
        <Text
          style={{
            color: isSelected ? t.colors.white : TEXT,
            fontWeight: isSelected ? "800" : "700",
            fontSize: 13,
          }}
        >
          {d.getDate()}
        </Text>

        {count > 0 ? (
          <View
            style={[
              styles.countPill,
              {
                backgroundColor: isSelected ? t.colors.white : MUTED,
                borderColor: BORDER,
              },
            ]}
          >
            <Text
              style={{
                color: isSelected ? PRIMARY : TEXT,
                fontSize: 11,
                fontWeight: "800",
              }}
            >
              {count}
            </Text>
          </View>
        ) : (
          <View style={{ height: 18 }} />
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BG }} edges={["top", "left", "right"]}>
      {/* Header */}
      <View style={[styles.topBar, { borderBottomColor: BORDER, backgroundColor: BG }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={TEXT} />
        </TouchableOpacity>

        <Text style={{ color: TEXT, fontSize: 18, fontWeight: "900" }}>Outfit Calendar</Text>

        <TouchableOpacity
          onPress={() => navigation.navigate("VirtualTryOn")}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Open Virtual Try-On"
        >
          <Ionicons name="sparkles-outline" size={22} color={TEXT} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
        {/* Month controls */}
        <View style={[styles.monthRow, { backgroundColor: CARD_BG, borderColor: BORDER }]}>
          <TouchableOpacity
            onPress={() => setMonthCursor((m) => addMonths(m, -1))}
            style={styles.monthBtn}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={18} color={TEXT} />
            <Text style={{ color: TEXT, fontWeight: "800" }}>Prev</Text>
          </TouchableOpacity>

          <Text style={{ color: TEXT, fontSize: 16, fontWeight: "900" }}>{monthLabel}</Text>

          <TouchableOpacity
            onPress={() => setMonthCursor((m) => addMonths(m, 1))}
            style={styles.monthBtn}
            accessibilityRole="button"
            accessibilityLabel="Next month"
          >
            <Text style={{ color: TEXT, fontWeight: "800" }}>Next</Text>
            <Ionicons name="chevron-forward" size={18} color={TEXT} />
          </TouchableOpacity>
        </View>

        {/* Preset Scheduling Panel */}
        {preset ? (
          <View style={[styles.presetPanel, { backgroundColor: CARD_BG, borderColor: BORDER }]}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons name="sparkles" size={18} color={PRIMARY} />
              <Text style={{ marginLeft: 8, color: TEXT, fontWeight: "900", fontSize: 15 }}>
                Schedule your preset
              </Text>

              <View style={{ flex: 1 }} />

              <TouchableOpacity
                onPress={clearPreset}
                style={{ padding: 8, borderRadius: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Clear preset"
              >
                <Ionicons name="close" size={18} color={TEXT} />
              </TouchableOpacity>
            </View>

            <Text style={{ color: MUTED_TEXT, marginTop: 6 }}>
              Select a day, pick a time, then tap “Schedule”.
            </Text>

            <Text style={{ color: TEXT, fontWeight: "900", marginTop: 12, marginBottom: 6 }}>
              Time
            </Text>
            <View style={styles.pillsRow}>
              {TIME_PRESETS.map((p) => {
                const active = schedTimeMin === p.minutes;
                return (
                  <TouchableOpacity
                    key={p.label}
                    onPress={() => setSchedTimeMin(p.minutes)}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: active ? PRIMARY : MUTED,
                        borderColor: BORDER,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? "#fff" : TEXT, fontWeight: "900" }}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={{ color: TEXT, fontWeight: "900", marginTop: 12, marginBottom: 6 }}>
              Reminder
            </Text>
            <View style={styles.pillsRow}>
              {REMINDER_PRESETS.map((p) => {
                const active = reminderMin === p.minutes;
                return (
                  <TouchableOpacity
                    key={p.label}
                    onPress={() => setReminderMin(p.minutes)}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: active ? PRIMARY : MUTED,
                        borderColor: BORDER,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? "#fff" : TEXT, fontWeight: "900" }}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              onPress={schedulePreset}
              disabled={scheduling}
              style={[
                styles.scheduleBtn,
                { backgroundColor: PRIMARY, opacity: scheduling ? 0.7 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Schedule preset"
            >
              <Text style={{ color: "#fff", fontWeight: "900" }}>
                {scheduling ? "Scheduling…" : `Schedule on ${selectedKey}`}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Day-of-week headers */}
        <View style={styles.dowRow}>
          {["S", "M", "T", "W", "T", "F", "S"].map((x) => (
            <Text
              key={x}
              style={{
                width: "14.2857%",
                textAlign: "center",
                color: MUTED_TEXT,
                fontWeight: "800",
              }}
            >
              {x}
            </Text>
          ))}
        </View>

        {/* Calendar grid */}
        <View style={styles.gridWrap}>{gridDays.map(renderDayCell)}</View>

        {/* Selected day details */}
        <View style={{ marginTop: 16 }}>
          <Text style={{ color: TEXT, fontSize: 16, fontWeight: "900", marginBottom: 8 }}>
            {selectedKey}
          </Text>

          {loading ? (
            <View style={{ paddingVertical: 20 }}>
              <ActivityIndicator />
            </View>
          ) : selectedEntries.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: CARD_BG, borderColor: BORDER }]}>
              <Text style={{ color: TEXT, fontWeight: "900", marginBottom: 6 }}>
                No outfits planned
              </Text>
              <Text style={{ color: MUTED_TEXT }}>Tap ✨ in the top-right to create a try-on.</Text>
            </View>
          ) : (
            selectedEntries.map((entry) => {
              const dt = entry.startAt?.toDate?.() ?? new Date();
              const timeLabel = dt.toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              });

              return (
                <View
                  key={entry.id}
                  style={[styles.entryCard, { backgroundColor: CARD_BG, borderColor: BORDER }]}
                >
                  <View style={styles.entryTopRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: TEXT, fontWeight: "900", fontSize: 15 }}>
                        {timeLabel} {entry.mood ? `• ${entry.mood}` : ""}
                      </Text>

                      {!!entry.note && (
                        <Text style={{ color: MUTED_TEXT, marginTop: 4 }}>{entry.note}</Text>
                      )}
                    </View>

                    <TouchableOpacity
                      onPress={() => handleDelete(entry)}
                      style={styles.trashBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Delete calendar entry"
                    >
                      <Ionicons name="trash-outline" size={18} color={t.colors.danger} />
                    </TouchableOpacity>
                  </View>

                  {!!entry.tryOnCompositeUrl && (
                    <Image
                      source={{ uri: entry.tryOnCompositeUrl }}
                      style={styles.composite}
                      resizeMode="cover"
                    />
                  )}

                  {/* item thumbnails */}
                  {Array.isArray(entry.items) && entry.items.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ marginTop: 10 }}
                    >
                      {entry.items.map((it) => (
                        <View key={it.id} style={styles.itemThumbWrap}>
                          {!!it.imageUrl ? (
                            <Image source={{ uri: it.imageUrl }} style={styles.itemThumb} />
                          ) : (
                            <View
                              style={[
                                styles.itemThumb,
                                {
                                  backgroundColor: MUTED,
                                  alignItems: "center",
                                  justifyContent: "center",
                                },
                              ]}
                            >
                              <Ionicons name="image-outline" size={18} color={MUTED_TEXT} />
                            </View>
                          )}

                          <Text
                            numberOfLines={1}
                            style={{
                              color: MUTED_TEXT,
                              fontSize: 11,
                              marginTop: 6,
                              maxWidth: 72,
                            }}
                          >
                            {it.category || "Item"}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  )}

                  {/* reminder badge */}
                  {entry.notificationId ? (
                    <View style={[styles.reminderRow, { borderTopColor: BORDER }]}>
                      <Ionicons name="notifications-outline" size={16} color={TEXT} />
                      <Text style={{ color: MUTED_TEXT, marginLeft: 6 }}>
                        Reminder scheduled
                        {entry.reminderMinutes ? ` • ${entry.reminderMinutes} min before` : ""}
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  topBar: {
    height: 56,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  iconBtn: {
    padding: 10,
    borderRadius: 10,
  },

  monthRow: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  monthBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
  },

  presetPanel: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  pillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  scheduleBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  dowRow: {
    flexDirection: "row",
    marginBottom: 8,
  },

  gridWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  dayCell: {
    width: "14.2857%",
    aspectRatio: 1,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    paddingBottom: 6,
    marginBottom: 8,
  },
  countPill: {
    minWidth: 22,
    height: 18,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },

  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },

  entryCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  entryTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  trashBtn: {
    padding: 8,
    borderRadius: 12,
  },
  composite: {
    width: "100%",
    height: 220,
    borderRadius: 14,
    marginTop: 10,
  },

  itemThumbWrap: {
    marginRight: 12,
    alignItems: "center",
  },
  itemThumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
  },

  reminderRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
});
