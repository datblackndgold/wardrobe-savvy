import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { db, auth } from '../firebase.ts';
import { collection, getDocs } from 'firebase/firestore';
import Purchases from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { FREE_LIMITS } from '../utils/proLimits.ts';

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
  const [isPro, setIsPro] = useState(false);
  const navigation = useNavigation();
  const route = useRoute();

  // Pro status checker (Capital "P")
  const fetchProStatus = async () => {
    try {
      // @ts-ignore
      const customerInfo = await Purchases.getCustomerInfo();
      setIsPro(!!customerInfo.entitlements.active['Pro']);
    } catch {
      setIsPro(false);
    }
  };

  // Listen for callback from SubscriptionScreen (Pro upgrade)
  useEffect(() => {
    if (route.params && typeof route.params.onProUpgrade === "function") {
      fetchProStatus();
      navigation.setParams({ onProUpgrade: undefined });
    }
  }, [route.params]);

  // Check Pro status on mount
  useEffect(() => {
    fetchProStatus();
  }, []);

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

  // Floating Back Button
  const BackButton = () => (
    <TouchableOpacity
      style={styles.backButton}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      <Ionicons name="arrow-back" size={28} color="#222" />
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={styles.loaderContainer}>
        <BackButton />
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

    const key = dt.toISOString().slice(0, 10);
    counts[key] = (counts[key] || 0) + 1;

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

  // Soft cap for non-Pro users
  const visibleUnderused = isPro
    ? underUsed
    : underUsed.slice(0, FREE_LIMITS.insightUnderused);

  const atFreeLimit = !isPro && underUsed.length > FREE_LIMITS.insightUnderused;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <BackButton />
      <Text style={[styles.sectionTitle, { marginTop: 36 }]}>🗓️ Usage Heatmap (Last 12 Months)</Text>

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

      <Text style={styles.sectionTitle}>🚨 Items Not Worn in Last 30 Days</Text>

      {underUsed.length === 0 ? (
        <Text style={styles.alertText}>✅ All items have been used recently!</Text>
      ) : (
        <>
          <FlatList
            data={visibleUnderused}
            keyExtractor={item => item.id}
            renderItem={({ item }) => (
              <View style={styles.alertItemBox}>
                <Text style={styles.alertItem}>• {item.category} ({item.color})</Text>
              </View>
            )}
          />
          {/* Gating Banner */}
          {atFreeLimit && (
            <View style={styles.lockBanner}>
              <Ionicons name="lock-closed" size={24} color="#3887fd" style={{ marginRight: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.lockBannerText}>
                  Only the first {FREE_LIMITS.insightUnderused} under-used items are shown.
                </Text>
                <Text style={styles.lockBannerSub}>
                  Unlock Pro to see all your wardrobe insights and get smarter recommendations!
                </Text>
              </View>
              <TouchableOpacity
                style={styles.upgradeBtn}
                onPress={() => navigation.navigate('Subscription', {
                  onProUpgrade: fetchProStatus
                })}
              >
                <Text style={styles.upgradeText}>Go Pro</Text>
              </TouchableOpacity>
            </View>
          )}
        </>
      )}

      {logs.length === 0 && (
        <Text style={[styles.alertText, { marginTop: 16 }]}>No usage logs yet — start saving outfits to track wear patterns!</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 16 },
  backButton: {
    position: 'absolute',
    top: 12,
    left: 5,
    zIndex: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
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
    color: '#222',
    // marginTop: 36 now set inline above for top element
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
  legendLabel: { fontSize: 12, color: '#333' },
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
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e6f0fb',
    borderRadius: 8,
    marginTop: 12,
    padding: 12,
    marginBottom: 10,
    elevation: 2,
  },
  lockBannerText: {
    color: '#3887fd',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  lockBannerSub: {
    color: '#555',
    fontSize: 13,
  },
  upgradeBtn: {
    backgroundColor: '#3887fd',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginLeft: 8,
  },
  upgradeText: {
    color: '#fff',
    fontWeight: 'bold',
  },
});
