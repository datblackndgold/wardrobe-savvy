import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Calendar, DateData } from 'react-native-calendars';
import { auth, db } from '../firebase.ts';
import {
  collection,
  getDocs,
  setDoc,
  doc,
  getDoc,
} from 'firebase/firestore';
import {
  WardrobeItem,
  WardrobeItemWithScore,
  suggestOutfits,
} from '../utils/matching.ts';
import Purchases from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { FREE_LIMITS } from '../utils/proLimits.ts';

export default function CalendarOutfitPlannerScreen() {
  const uid = auth.currentUser?.uid;
  const [selectedDate, setSelectedDate] = useState('');
  const [plannedOutfits, setPlannedOutfits] = useState<Record<string, any>>({});
  const [suggestion, setSuggestion] = useState<WardrobeItemWithScore[] | null>(null);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const navigation = useNavigation();
  const route = useRoute();

  // Pro status checker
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

  // Load plans
  useEffect(() => {
    if (!uid) return;
    const fetchPlans = async () => {
      const plansRef = collection(db, 'users', uid, 'plannedOutfits');
      const snapshot = await getDocs(plansRef);
      const plans: Record<string, any> = {};
      snapshot.forEach(docSnap => {
        plans[docSnap.id] = docSnap.data();
      });
      setPlannedOutfits(plans);
    };
    fetchPlans();
  }, [uid, isPro]);

  // Load wardrobe
  useEffect(() => {
    if (!uid) return;
    (async () => {
      const wardSnap = await getDocs(collection(db, 'users', uid, 'wardrobeItems'));
      setWardrobe(wardSnap.docs.map(d => d.data() as WardrobeItem));
    })();
  }, [uid, isPro]);

  // Cap logic
  const plannedCount = Object.keys(plannedOutfits).length;
  const atFreeLimit = !isPro && plannedCount >= FREE_LIMITS.planner;
  const canPlanMore =
    isPro ||
    plannedCount < FREE_LIMITS.planner ||
    (!!selectedDate && !!plannedOutfits[selectedDate]); // allow updating existing

  const handleSuggestOutfit = async () => {
    setLoading(true);
    try {
      const userRef = doc(db, 'users', uid!);
      const userSnap = await getDoc(userRef);
      const skinTone = userSnap.exists() ? userSnap.data().skinTone : 'Medium';
      const bodyType = userSnap.exists() ? userSnap.data().bodyType : 'Athletic';
      const results = await suggestOutfits(wardrobe, skinTone, bodyType);
      if (results?.[0]) {
        setSuggestion(results[0]);
      } else {
        Alert.alert('No outfits available', 'Add more wardrobe items for better suggestions.');
      }
    } catch (err) {
      Alert.alert('Error', 'Failed to generate outfit suggestion.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveOutfit = async () => {
    if (!suggestion || !selectedDate) return;

    // Free: allow updating existing, but no new adds past cap
    if (!isPro && !plannedOutfits[selectedDate] && plannedCount >= FREE_LIMITS.planner) {
      Alert.alert(
        'Upgrade Required',
        `Free accounts can only plan ${FREE_LIMITS.planner} outfit events. Go Pro to unlock unlimited calendar planning!`,
        [
          { text: 'Go Pro', onPress: () => navigation.navigate('Subscription', {
              onProUpgrade: fetchProStatus
            })
          },
          { text: 'Cancel', style: 'cancel' }
        ]
      );
      return;
    }

    try {
      const ref = doc(db, 'users', uid!, 'plannedOutfits', selectedDate);
      await setDoc(ref, { items: suggestion, date: selectedDate });
      setPlannedOutfits(prev => ({
        ...prev,
        [selectedDate]: { items: suggestion, date: selectedDate },
      }));
      Alert.alert('Saved!', `Outfit saved for ${selectedDate}`);
      setSuggestion(null);
    } catch (err) {
      Alert.alert('Error', 'Failed to save planned outfit.');
    }
  };

  const planned = selectedDate ? plannedOutfits[selectedDate]?.items : null;

  const markedDates: Record<string, any> = {};
  Object.keys(plannedOutfits).forEach(date => {
    markedDates[date] = { marked: true, dotColor: '#3887fd' };
  });
  if (selectedDate) {
    markedDates[selectedDate] = {
      ...(markedDates[selectedDate] || {}),
      selected: true,
      selectedColor: '#3887fd',
    };
  }

  const renderOutfitItem = ({ item }: { item: WardrobeItemWithScore }) => (
    <View style={styles.outfitItem}>
      <Text style={styles.outfitText}>• {item.category} – {item.color}</Text>
      {item.score != null && (
        <Text style={styles.scoreText}>Match Score: {(item.score * 100).toFixed(1)}%</Text>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      {/* === Back Button === */}
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
        hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      >
        <Ionicons name="arrow-back" size={28} color="#222" />
      </TouchableOpacity>

      <Text style={styles.header}>Outfit Calendar</Text>

      <Calendar
        onDayPress={(day: DateData) => setSelectedDate(day.dateString)}
        markedDates={markedDates}
        style={styles.calendar}
        theme={{
          selectedDayBackgroundColor: '#3887fd',
          todayTextColor: '#3887fd',
        }}
      />

      {/* Cap status and Pro upsell */}
      <View style={{ alignItems: 'center', marginBottom: 8 }}>
        <Text style={styles.capNotice}>
          {isPro
            ? 'Unlimited calendar planning with Pro!'
            : `${plannedCount} / ${FREE_LIMITS.planner} planned events`}
        </Text>
        {!isPro && atFreeLimit && (
          <TouchableOpacity
            style={styles.upgradeButton}
            onPress={() => navigation.navigate('Subscription', {
              onProUpgrade: fetchProStatus
            })}
          >
            <Text style={styles.upgradeText}>Go Pro for Unlimited Events</Text>
          </TouchableOpacity>
        )}
      </View>

      {selectedDate ? (
        <View style={styles.section}>
          <Text style={styles.selectedDateText}>Date: {selectedDate}</Text>

          {planned ? (
            <>
              <Text style={styles.outfitSectionTitle}>Planned Outfit:</Text>
              <FlatList
                data={planned}
                keyExtractor={(item) => item.id}
                renderItem={renderOutfitItem}
                contentContainerStyle={styles.outfitList}
              />
            </>
          ) : suggestion ? (
            <>
              <Text style={styles.outfitSectionTitle}>Suggested Outfit:</Text>
              <FlatList
                data={suggestion}
                keyExtractor={(item) => item.id}
                renderItem={renderOutfitItem}
                contentContainerStyle={styles.outfitList}
              />
              {/* Save button only active if cap not hit or updating */}
              <TouchableOpacity
                style={[
                  styles.button,
                  loading && styles.disabledButton,
                  !canPlanMore && { opacity: 0.7 },
                ]}
                onPress={handleSaveOutfit}
                disabled={loading || !canPlanMore}
              >
                <Text style={styles.buttonText}>
                  {canPlanMore ? 'Save Outfit' : 'Go Pro for More'}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[styles.button, loading && styles.disabledButton]}
              onPress={handleSuggestOutfit}
              disabled={loading}
            >
              <Text style={styles.buttonText}>Suggest Outfit</Text>
            </TouchableOpacity>
          )}
          {loading && <ActivityIndicator style={{ marginTop: 12 }} color="#3887fd" />}
        </View>
      ) : (
        <Text style={styles.instruction}>Tap a date to view or plan an outfit.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: '#fff' },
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
  header: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginVertical: 10, marginTop: 36 },
  calendar: { borderRadius: 12, marginBottom: 20 },
  section: { marginTop: 10 },
  selectedDateText: { fontSize: 16, fontWeight: '600', marginBottom: 10 },
  instruction: {
    marginTop: 20,
    textAlign: 'center',
    fontSize: 16,
    color: '#888',
  },
  outfitSectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 6,
    color: '#333',
  },
  outfitList: {
    paddingBottom: 8,
  },
  outfitItem: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#f0f4fc',
    marginBottom: 8,
  },
  outfitText: {
    fontSize: 15,
    color: '#333',
  },
  scoreText: {
    fontSize: 12,
    color: '#888',
  },
  button: {
    marginTop: 14,
    backgroundColor: '#3887fd',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  disabledButton: {
    backgroundColor: '#9dc8fd',
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  capNotice: {
    color: '#666',
    fontSize: 14,
    marginBottom: 2,
  },
  upgradeButton: {
    marginTop: 10,
    backgroundColor: '#3887fd',
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 8,
    alignSelf: 'center',
  },
  upgradeText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
});
