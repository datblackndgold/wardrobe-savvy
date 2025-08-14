// src/screens/WardrobeInsightsScreen.tsx
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  StatusBar,
  Dimensions,
  StyleSheet,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { db, auth } from '../firebase.ts';
import { collection, getDocs } from 'firebase/firestore';
import Purchases from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext.tsx';
import { FREE_LIMITS } from '../utils/proLimits.ts';

type UsageLog = {
  uid: string;
  itemId: string;
  timestamp: { toDate: () => Date } | Date;
};

type WardrobeItem = {
  uid: string;
  id: string;
  category: string;
  color: string;
};

const screenWidth = Dimensions.get('window').width;
const isTablet = screenWidth >= 768;

const CELL_BASE = 16;          // base size for day cell
const CELL_GAP = 2;            // gap between cells

// Add alpha to hex (#RRGGBB)
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Start-of-day helper
function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Align a date to the **previous Sunday** (GitHub-style heatmap)
function alignToPreviousSunday(d: Date) {
  const x = startOfDay(d);
  const day = x.getDay(); // 0=Sun
  x.setDate(x.getDate() - day);
  return x;
}

// ---------- Header ----------
function Header({ onBack }: { onBack: () => void }) {
  const theme = useTheme();
  const H_PAD = isTablet ? theme.spacing(4) : theme.spacing(2);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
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
          alignItems: 'center',
          justifyContent: 'center',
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
        <Text style={[theme.textStyles.h2, { color: theme.colors.textPrimary, fontWeight: '700' }]}>
          Wardrobe Insights
        </Text>
        <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary, marginTop: 2 }]}>
          Usage trends & under‑used items
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );
}

export default function WardrobeInsightsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const [loading, setLoading] = useState(true);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [logs, setLogs] = useState<UsageLog[]>([]);
  const [isPro, setIsPro] = useState(false);

  const H_PAD = isTablet ? theme.spacing(4) : theme.spacing(2);
  const CELL = isTablet ? CELL_BASE + 2 : CELL_BASE; // slightly bigger on tablet
  const COLUMN_WIDTH = CELL + CELL_GAP; // used for month label spacing

  // Pro status
  const fetchProStatus = useCallback(async () => {
    try {
      // @ts-ignore
      const customerInfo = await Purchases.getCustomerInfo();
      setIsPro(!!customerInfo.entitlements.active['Pro']);
    } catch {
      setIsPro(false);
    }
  }, []);

  // Listen for callback from SubscriptionScreen (Pro upgrade)
  useEffect(() => {
    if (route.params && typeof route.params.onProUpgrade === 'function') {
      fetchProStatus();
      navigation.setParams({ onProUpgrade: undefined });
    }
  }, [route.params, fetchProStatus, navigation]);

  // Check Pro on mount
  useEffect(() => {
    fetchProStatus();
  }, [fetchProStatus]);

  // Fetch wardrobe + logs
  useEffect(() => {
    async function fetchData() {
      const uid = auth.currentUser?.uid;
      if (!uid) {
        setLoading(false);
        return;
      }
      setLoading(true);

      try {
        const clothesSnap = await getDocs(collection(db, 'clothes'));
        const clothes: WardrobeItem[] = [];
        clothesSnap.forEach((docSnap) => {
          const data: any = docSnap.data();
          if (data.uid === uid) {
            clothes.push({
              id: docSnap.id,
              uid: data.uid,
              category: data.category,
              color: data.color,
            });
          }
        });

        const logsSnap = await getDocs(collection(db, 'usageLogs'));
        const usage: UsageLog[] = [];
        logsSnap.forEach((docSnap) => {
          const data: any = docSnap.data();
          if (data.uid === uid) {
            usage.push({
              uid: data.uid,
              itemId: data.itemId,
              timestamp: data.timestamp,
            });
          }
        });

        setWardrobe(clothes);
        setLogs(usage);
      } catch (e: any) {
        Alert.alert('Error', e?.message || 'Failed to load insights.');
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, []);

  if (loading) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' }}
        edges={['top', 'left', 'right']}
      >
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  // --------- Build heatmap data (aligned to previous Sunday) ----------
  const {
    weeks,               // DayHeat[week][day] (7 per column)
    monthLabels,         // array of { label, columnIndex }
    underUsed,
    visibleUnderused,
    atFreeLimit,
  } = useMemo(() => {
    // Aggregate counts per day & last used per item
    const counts: Record<string, number> = {};
    const lastUsed: Record<string, Date> = {};

    logs.forEach((log) => {
      const dt =
        typeof log.timestamp === 'object' && 'toDate' in log.timestamp
          ? log.timestamp.toDate()
          : new Date(log.timestamp as Date);

      const dayKey = startOfDay(dt).toISOString().slice(0, 10);
      counts[dayKey] = (counts[dayKey] || 0) + 1;

      if (!lastUsed[log.itemId] || dt > lastUsed[log.itemId]) {
        lastUsed[log.itemId] = dt;
      }
    });

    const today = startOfDay(new Date());
    const oneYearAgo = new Date(today);
    oneYearAgo.setDate(oneYearAgo.getDate() - 365);

    // Align the start to the previous Sunday
    const alignedStart = alignToPreviousSunday(oneYearAgo);

    // Build the full range day-by-day up to *today*, then pad to complete the last week
    const days: Date[] = [];
    let cursor = new Date(alignedStart);
    while (cursor <= today) {
      days.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    // pad to complete a week (7)
    const remainder = days.length % 7;
    if (remainder !== 0) {
      const padCount = 7 - remainder;
      for (let i = 0; i < padCount; i++) {
        days.push(new Date(days[days.length - 1].getTime() + (i + 1) * 24 * 60 * 60 * 1000));
      }
    }

    type DayHeat = { date: Date; heat: number };
    const heatDays: DayHeat[] = days.map((date) => {
      const key = date.toISOString().slice(0, 10);
      const count = counts[key] || 0;
      const heat = count === 0 ? 0 : count < 2 ? 1 : count < 4 ? 2 : count < 6 ? 3 : 4;
      return { date, heat };
    });

    // Convert into columns (weeks), each with 7 rows (Sun..Sat)
    const weeks: DayHeat[][] = [];
    for (let i = 0; i < heatDays.length; i += 7) {
      weeks.push(heatDays.slice(i, i + 7));
    }

    // Month labels: label at the first column where the month changes
    const monthLabels: { label: string; columnIndex: number }[] = [];
    let prevMonth = -1;
    weeks.forEach((week, idx) => {
      const firstDay = week[0]?.date;
      if (!firstDay) return;
      const m = firstDay.getMonth();
      if (m !== prevMonth) {
        monthLabels.push({
          label: firstDay.toLocaleString(undefined, { month: 'short' }),
          columnIndex: idx,
        });
        prevMonth = m;
      }
    });

    // Under-used items (not worn in last 30 days)
    const threshold = new Date(today);
    threshold.setDate(threshold.getDate() - 30);

    const underUsed = wardrobe.filter((item) => {
      const lu = lastUsed[item.id];
      return !lu || lu < threshold;
    });

    const visibleUnderused = isPro ? underUsed : underUsed.slice(0, FREE_LIMITS.insightUnderused);
    const atFreeLimit = !isPro && underUsed.length > FREE_LIMITS.insightUnderused;

    return { weeks, monthLabels, underUsed, visibleUnderused, atFreeLimit };
  }, [logs, wardrobe, isPro]);

  // Heat colors using theme
  const HEAT_COLORS = [
    withAlpha(theme.colors.muted, 0.2), // 0
    withAlpha(theme.colors.info, 0.25),
    withAlpha(theme.colors.info, 0.45),
    withAlpha(theme.colors.info, 0.65),
    withAlpha(theme.colors.info, 0.9),  // 4+
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <Header onBack={() => navigation.goBack()} />

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: H_PAD,
            paddingTop: theme.spacing(2),
            paddingBottom: theme.spacing(5),
            rowGap: theme.spacing(2),
          }}
        >
          {/* Usage Heatmap */}
          <View>
            <Text
              style={[
                theme.textStyles.h3,
                { color: theme.colors.textPrimary, fontWeight: '700', marginBottom: theme.spacing(1) },
              ]}
            >
              🗓️ Usage Heatmap (Last 12 Months)
            </Text>

            {/* Month labels row */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                <View style={{ flexDirection: 'row', marginLeft: CELL_GAP / 2, marginBottom: 4 }}>
                  {monthLabels.map(({ label, columnIndex }) => (
                    <View
                      key={`${label}-${columnIndex}`}
                      style={{ width: COLUMN_WIDTH * Math.max(columnIndex - (monthLabels.findIndex(m => m.columnIndex === columnIndex) > 0 ? monthLabels[monthLabels.findIndex(m => m.columnIndex === columnIndex) - 1].columnIndex : columnIndex), 1), }}
                    />
                  ))}
                </View>
              </View>
            </ScrollView>

            {/* Labels + Heatmap (labels rendered separately for predictable spacing) */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                {/* Month labels spaced to columns */}
                <View style={{ flexDirection: 'row', marginLeft: CELL_GAP / 2, marginBottom: 4 }}>
                  {(() => {
                    const nodes: React.ReactNode[] = [];
                    let lastIdx = 0;
                    monthLabels.forEach(({ label, columnIndex }, i) => {
                      const gapCols = columnIndex - lastIdx;
                      if (gapCols > 0) {
                        nodes.push(<View key={`gap-${i}`} style={{ width: gapCols * COLUMN_WIDTH }} />);
                      }
                      nodes.push(
                        <Text
                          key={`ml-${label}-${columnIndex}`}
                          style={[theme.textStyles.small, { color: theme.colors.textSecondary, minWidth: COLUMN_WIDTH }]}
                          numberOfLines={1}
                        >
                          {label}
                        </Text>
                      );
                      lastIdx = columnIndex + 1;
                    });
                    return nodes;
                  })()}
                </View>

                {/* Heatmap grid */}
                <View style={{ flexDirection: 'row', paddingVertical: 4 }}>
                  {weeks.map((week, wi) => (
                    <View key={wi} style={{ flexDirection: 'column' }}>
                      {week.map(({ heat }, di) => (
                        <View
                          key={di}
                          style={{
                            width: CELL,
                            height: CELL,
                            margin: CELL_GAP / 2,
                            borderRadius: 3,
                            backgroundColor: HEAT_COLORS[heat],
                          }}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            </ScrollView>

            {/* Legend */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginTop: theme.spacing(1),
                marginBottom: theme.spacing(2),
              }}
            >
              {HEAT_COLORS.map((color, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginRight: 12 }}>
                  <View
                    style={{
                      width: CELL,
                      height: CELL,
                      marginRight: 4,
                      borderRadius: 3,
                      backgroundColor: color,
                    }}
                  />
                  <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>
                    {i === 0 ? '0' : i === HEAT_COLORS.length - 1 ? '4+' : `${i}`}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Under-used Items */}
          <View>
            <Text
              style={[
                theme.textStyles.h3,
                { color: theme.colors.textPrimary, fontWeight: '700', marginBottom: theme.spacing(1) },
              ]}
            >
              🚨 Items Not Worn in Last 30 Days
            </Text>

            {underUsed.length === 0 ? (
              <Text style={[theme.textStyles.body, { color: theme.colors.success }]}>
                ✅ All items have been used recently!
              </Text>
            ) : (
              <View
                style={{
                  backgroundColor: theme.colors.cardBackground,
                  borderRadius: theme.radius.lg,
                  padding: theme.spacing(2),
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: withAlpha(theme.colors.muted, 0.2),
                }}
              >
                {visibleUnderused.map((item) => (
                  <View
                    key={item.id}
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      backgroundColor: withAlpha(theme.colors.muted, 0.06),
                      borderRadius: theme.radius.md,
                      marginBottom: 8,
                    }}
                  >
                    <Text style={[theme.textStyles.body, { color: theme.colors.textPrimary }]}>
                      • {item.category} ({item.color})
                    </Text>
                  </View>
                ))}

                {/* Gating Banner */}
                {atFreeLimit && (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: withAlpha(theme.colors.primary, 0.12),
                      borderRadius: theme.radius.lg,
                      padding: theme.spacing(1.5),
                      marginTop: theme.spacing(1),
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: withAlpha(theme.colors.primary, 0.25),
                    }}
                  >
                    <Ionicons
                      name="lock-closed"
                      size={22}
                      color={theme.colors.primary}
                      style={{ marginRight: theme.spacing(1) }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          theme.textStyles.body,
                          { color: theme.colors.primary, fontWeight: '700', marginBottom: 2 },
                        ]}
                      >
                        Only the first {FREE_LIMITS.insightUnderused} under‑used items are shown.
                      </Text>
                      <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>
                        Unlock Pro to see all insights and get smarter recommendations.
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() =>
                        navigation.navigate('Subscription' as never, {
                          onProUpgrade: fetchProStatus,
                        } as never)
                      }
                      activeOpacity={0.9}
                      style={{
                        height: 44,
                        paddingHorizontal: theme.spacing(2),
                        borderRadius: theme.radius.md,
                        backgroundColor: theme.colors.primary,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginLeft: theme.spacing(1),
                      }}
                    >
                      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>Go Pro</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            {logs.length === 0 && (
              <Text
                style={[
                  theme.textStyles.body,
                  { color: theme.colors.textSecondary, marginTop: theme.spacing(2), fontStyle: 'italic' },
                ]}
              >
                No usage logs yet — start saving outfits to track wear patterns!
              </Text>
            )}
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
