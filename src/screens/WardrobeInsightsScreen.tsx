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
import { db, auth } from '../firebase.ts';
import { collection, getDocs } from 'firebase/firestore';

const CELL_SIZE = 16;
const CELL_MARGIN = 2;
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
  const [loading, setLoading] = useState(true);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [logs, setLogs] = useState<UsageLog[]>([]);

  useEffect(() => {
    async function fetchData() {
      const uid = auth.currentUser?.uid;
      if (!uid) return;

      setLoading(true);

      const clothesSnap = await getDocs(collection(db, 'clothes'));
      const clothes: WardrobeItem[] = [];
      clothesSnap.forEach(doc => {
        const data = doc.data();
        if (data.uid === uid) {
          clothes.push({ id: doc.id, uid: data.uid, category: data.category, color: data.color });
        }
      });

      const logsSnap = await getDocs(collection(db, 'usageLogs'));
      const usage: UsageLog[] = [];
      logsSnap.forEach(doc => {
        const data = doc.data();
        if (data.uid === uid) {
          usage.push({ uid: data.uid, itemId: data.itemId, timestamp: data.timestamp });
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
        <ActivityIndicator size="large" color="#3887fd" />
      </View>
    );
  }

  const counts: Record<string, number> = {};
  const lastUsed: Record<string, Date> = {};

  logs.forEach(log => {
    const dt = typeof log.timestamp === 'object' && 'toDate' in log.timestamp
      ? log.timestamp.toDate()
      : new Date(log.timestamp as Date);

    const dayKey = dt.toISOString().slice(0, 10);
    counts[dayKey] = (counts[dayKey] || 0) + 1;

    if (!lastUsed[log.itemId] || dt > lastUsed[log.itemId]) {
      lastUsed[log.itemId] = dt;
    }
  });

  const today = new Date();
  const yearAgo = new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000);
  const allDays: Date[] = [];

  for (let d = new Date(yearAgo); d <= today; d.setDate(d.getDate() + 1)) {
    allDays.push(new Date(d));
  }

  type DayHeat = { date: Date; heat: number };
  const dayHeat: DayHeat[] = allDays.map(date => {
    const key = date.toISOString().slice(0, 10);
    const count = counts[key] || 0;
    const heat = count === 0 ? 0 : count < 2 ? 1 : count < 4 ? 2 : count < 6 ? 3 : 4;
    return { date: new Date(date), heat };
  });

  const weeks: DayHeat[][] = [];
  dayHeat.forEach(day => {
    const weekIndex = Math.floor((day.date.getTime() - yearAgo.getTime()) / (7 * 24 * 60 * 60 * 1000));
    if (!weeks[weekIndex]) weeks[weekIndex] = [];
    weeks[weekIndex].push(day);
  });

  const threshold = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const underUsed = wardrobe.filter(item => {
    const lu = lastUsed[item.id];
    return !lu || lu < threshold;
  });

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.sectionTitle}>Usage Heatmap (Last 12 Months)</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.calendar}>
          {weeks.map((week, wi) => (
            <View key={wi} style={styles.weekColumn}>
              {week.map(({ heat }, di) => (
                <View
                  key={di}
                  style={[styles.dayCell, { backgroundColor: HEAT_COLORS[heat] }]}
                />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={styles.legendRow}>
        {HEAT_COLORS.map((color, i) => (
          <View key={i} style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: color }]} />
            <Text style={styles.legendLabel}>
              {i === 0 ? '0' : i === HEAT_COLORS.length - 1 ? '4+' : `${i}`}
            </Text>
          </View>
        ))}
      </View>

      <Text style={styles.sectionTitle}>Items Not Worn in Last 30 Days</Text>
      {underUsed.length === 0 ? (
        <Text style={styles.alertText}>✅ All items have been used recently!</Text>
      ) : (
        <FlatList
          data={underUsed}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <View style={styles.alertItemBox}>
              <Text style={styles.alertItem}>• {item.category} ({item.color})</Text>
            </View>
          )}
        />
      )}

      {logs.length === 0 && (
        <Text style={[styles.alertText, { marginTop: 16 }]}>
          No outfit usage logs yet — start by saving outfits to track your style!
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 16 },
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 10,
  },
  calendar: { flexDirection: 'row', paddingVertical: 4 },
  weekColumn: { flexDirection: 'column' },
  dayCell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    minWidth: 16,
    margin: CELL_MARGIN / 2,
    borderRadius: 2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 20,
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
    color: '#555',
  },
  alertItemBox: {
    padding: 10,
    backgroundColor: '#f9f9f9',
    borderRadius: 6,
    marginVertical: 4,
  },
  alertItem: {
    fontSize: 15,
    color: '#333',
  },
});
