// src/screens/WardrobeInsightsScreen.tsx

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { db, auth } from '../firebase';
import { collection, getDocs } from 'firebase/firestore';

const CELL_SIZE = 16;
const CELL_MARGIN = 2;
// 0–4+ intensity colors
const HEAT_COLORS = ['#eeeeee', '#c6e48b', '#7bc96f', '#239a3b', '#196127'];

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

export default function WardrobeInsightsScreen() {
  const [loading, setLoading] = useState<boolean>(true);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [logs, setLogs] = useState<UsageLog[]>([]);

  useEffect(() => {
    async function fetchData(): Promise<void> {
      const uid = auth.currentUser?.uid;
      if (!uid) return;

      setLoading(true);

      // Load clothes for this user
      const clothesSnap = await getDocs(collection(db, 'clothes'));
      const clothes: WardrobeItem[] = [];
      clothesSnap.forEach(doc => {
        const data = doc.data() as any;
        if (data.uid === uid) {
          clothes.push({
            id: doc.id,
            uid: data.uid,
            category: data.category,
            color: data.color,
          });
        }
      });

      // Load usage logs for this user
      const logsSnap = await getDocs(collection(db, 'usageLogs'));
      const usage: UsageLog[] = [];
      logsSnap.forEach(doc => {
        const data = doc.data() as any;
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
      setLoading(false);
    }

    fetchData();
  }, []);

  if (loading) {
    return (
      <View style={styles.loaderContainer}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  // Aggregate daily counts & last-used dates
  const counts: Record<string, number> = {};
  const lastUsed: Record<string, Date> = {};

  logs.forEach((log: UsageLog) => {
    const dt: Date =
      typeof (log.timestamp as any).toDate === 'function'
        ? (log.timestamp as { toDate: () => Date }).toDate()
        : (log.timestamp as Date);

    const dayKey: string = dt.toISOString().slice(0, 10);
    counts[dayKey] = (counts[dayKey] || 0) + 1;

    const prev: Date | undefined = lastUsed[log.itemId];
    if (!prev || dt > prev) {
      lastUsed[log.itemId] = dt;
    }
  });

  // Build the past-12-months day array and bucket into heat levels
  const today: Date = new Date();
  const yearAgo: Date = new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000);

  const allDays: Date[] = [];
  for (
    let d = new Date(yearAgo);
    d <= today;
    d.setDate(d.getDate() + 1)
  ) {
    allDays.push(new Date(d));
  }

  type DayHeat = { date: Date; heat: number };
  const dayHeat: DayHeat[] = allDays.map((day: Date) => {
    const key: string = day.toISOString().slice(0, 10);
    const c: number = counts[key] || 0;
    const heat: number =
      c === 0 ? 0 : c < 2 ? 1 : c < 4 ? 2 : c < 6 ? 3 : 4;
    return { date: new Date(day), heat };
  });

  // Group daily entries into weeks for layout
  const weeks: DayHeat[][] = [];
  dayHeat.forEach(({ date, heat }: DayHeat) => {
    const weekIndex: number = Math.floor(
      (date.getTime() - yearAgo.getTime()) /
        (7 * 24 * 60 * 60 * 1000)
    );
    if (!weeks[weekIndex]) weeks[weekIndex] = [];
    weeks[weekIndex].push({ date, heat });
  });

  // Identify under-used items (no log in last 30 days)
  const threshold: Date = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const underUsed: WardrobeItem[] = wardrobe.filter(
    (item: WardrobeItem) => {
      const lu: Date | undefined = lastUsed[item.id];
      return !lu || lu < threshold;
    }
  );

  return (
    <ScrollView style={styles.container}>
      {/* Usage Heatmap */}
      <Text style={styles.sectionTitle}>
        Usage Heatmap (Last 12 Months)
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.calendar}>
          {weeks.map((week: DayHeat[], wi: number) => (
            <View key={wi} style={styles.weekColumn}>
              {week.map(({ heat }: DayHeat, di: number) => (
                <View
                  key={di}
                  style={[
                    styles.dayCell,
                    { backgroundColor: HEAT_COLORS[heat] },
                  ]}
                />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.legendRow}>
        {HEAT_COLORS.map((color: string, i: number) => (
          <View key={i} style={styles.legendItem}>
            <View
              style={[styles.legendSwatch, { backgroundColor: color }]}
            />
            <Text style={styles.legendLabel}>
              {i === 0 ? '0' : i === HEAT_COLORS.length - 1 ? '4+' : `${i}`}
            </Text>
          </View>
        ))}
      </View>

      {/* Under-Use Alerts */}
      <Text style={styles.sectionTitle}>
        Items Not Worn in Last 30 Days
      </Text>
      {underUsed.length === 0 ? (
        <Text style={styles.alertText}>
          All items have recent use—nice rotation!
        </Text>
      ) : (
        <FlatList
          data={underUsed}
          keyExtractor={(item: WardrobeItem) => item.id}
          renderItem={({ item }: { item: WardrobeItem }) => (
            <Text style={styles.alertItem}>
              • {item.category} ({item.color})
            </Text>
          )}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  calendar: { flexDirection: 'row', paddingVertical: 4 },
  weekColumn: { flexDirection: 'column' },
  dayCell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    margin: CELL_MARGIN / 2,
    borderRadius: 2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 12,
  },
  legendSwatch: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    marginRight: 4,
    borderRadius: 2,
  },
  legendLabel: { fontSize: 12 },
  alertText: {
    fontSize: 14,
    fontStyle: 'italic',
    paddingVertical: 8,
  },
  alertItem: { fontSize: 14, paddingVertical: 4 },
});
