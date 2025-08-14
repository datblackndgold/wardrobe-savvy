// src/screens/CalendarOutfitPlannerScreen.tsx
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { Calendar, DateData } from 'react-native-calendars';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';

import { auth, db } from '../firebase.ts';
import {
  collection,
  getDocs,
  setDoc,
  doc,
  getDoc,
} from 'firebase/firestore';

import { theme } from '../theme.ts';
import { FREE_LIMITS } from '../utils/proLimits.ts';

// Outfit engine types/helpers
import {
  WardrobeItem,
  WardrobeItemWithScore,
  suggestOutfits,
} from '../utils/matching.ts';

// RevenueCat thin wrappers (TS-safe)
import {
  ensureConfigured,
  getCustomerInfo as rcGetCustomerInfo,
  addCustomerInfoUpdateListener,
} from '../utils/purchases.ts';

const screenWidth = Dimensions.get('window').width;
const isTablet = screenWidth >= 768;

type RouteParams = {
  onProUpgrade?: () => void;
};

export default function CalendarOutfitPlannerScreen() {
  const uid = auth.currentUser?.uid;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { onProUpgrade } = (route.params || {}) as RouteParams;

  const [selectedDate, setSelectedDate] = useState<string>('');
  const [plannedOutfits, setPlannedOutfits] = useState<Record<string, { items: WardrobeItemWithScore[]; date: string }>>(
    {}
  );
  const [suggestion, setSuggestion] = useState<WardrobeItemWithScore[] | null>(null);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [initializing, setInitializing] = useState(true);

  // --- RevenueCat / Pro status ---
  const fetchProStatus = useCallback(async () => {
    try {
      ensureConfigured();
      const info = await rcGetCustomerInfo();
      const pro = !!info?.entitlements?.active?.['Pro'];
      setIsPro(pro);
      // push callback if provided (e.g. user upgraded elsewhere)
      if (pro && typeof onProUpgrade === 'function') {
        try { onProUpgrade(); } catch {}
      }
    } catch {
      setIsPro(false);
    } finally {
      setInitializing(false);
    }
  }, [onProUpgrade]);

  // Listen for entitlement updates
  useEffect(() => {
    ensureConfigured();
    const remove = addCustomerInfoUpdateListener((info) => {
      const pro = !!info?.entitlements?.active?.['Pro'];
      setIsPro(pro);
      if (pro && typeof onProUpgrade === 'function') {
        try { onProUpgrade(); } catch {}
      }
    });
    return () => {
      try { remove && remove(); } catch {}
    };
  }, [onProUpgrade]);

  // route callback pattern (if SubscriptionScreen returns)
  useEffect(() => {
    if (route.params && typeof (route.params as any).onProUpgrade === 'function') {
      fetchProStatus();
      navigation.setParams({ onProUpgrade: undefined });
    }
  }, [route.params, fetchProStatus, navigation]);

  // initial Pro check
  useEffect(() => {
    fetchProStatus();
  }, [fetchProStatus]);

  // Load planned outfits
  const loadPlans = useCallback(async () => {
    if (!uid) return;
    const plansRef = collection(db, 'users', uid, 'plannedOutfits');
    const snapshot = await getDocs(plansRef);
    const plans: Record<string, { items: WardrobeItemWithScore[]; date: string }> = {};
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as any;
      plans[docSnap.id] = { items: data.items || [], date: data.date || docSnap.id };
    });
    setPlannedOutfits(plans);
  }, [uid]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans, isPro]);

  // Load wardrobe
  useEffect(() => {
    if (!uid) return;
    (async () => {
      const wardSnap = await getDocs(collection(db, 'users', uid, 'wardrobeItems'));
      setWardrobe(wardSnap.docs.map((d) => d.data() as WardrobeItem));
    })();
  }, [uid, isPro]);

  // Cap logic
  const plannedCount = Object.keys(plannedOutfits).length;
  const atFreeLimit = !isPro && plannedCount >= FREE_LIMITS.planner;

  // Allow planning if:
  //  - Pro, OR
  //  - under cap, OR
  //  - editing the currently selected date (can modify existing entry even at cap)
  const canPlanMore = useMemo(() => {
    return (
      isPro ||
      plannedCount < FREE_LIMITS.planner ||
      (!!selectedDate && !!plannedOutfits[selectedDate])
    );
  }, [isPro, plannedCount, selectedDate, plannedOutfits]);

  // Generate a suggestion
  const handleSuggestOutfit = async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const userRef = doc(db, 'users', uid);
      const userSnap = await getDoc(userRef);
      const skinTone = userSnap.exists() ? userSnap.data().skinTone || 'Medium' : 'Medium';
      const bodyType = userSnap.exists() ? userSnap.data().bodyType || 'Athletic' : 'Athletic';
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

  // Save (or update) a planned outfit for the selected date
  const handleSaveOutfit = async () => {
    if (!uid || !suggestion || !selectedDate) return;

    if (!isPro && !plannedOutfits[selectedDate] && plannedCount >= FREE_LIMITS.planner) {
      Alert.alert(
        'Upgrade Required',
        `Free accounts can only plan ${FREE_LIMITS.planner} outfit events. Go Pro to unlock unlimited calendar planning!`,
        [
          {
            text: 'Go Pro',
            onPress: () =>
              navigation.navigate('Subscription', {
                onProUpgrade: fetchProStatus,
              }),
          },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }

    try {
      const ref = doc(db, 'users', uid, 'plannedOutfits', selectedDate);
      await setDoc(ref, { items: suggestion, date: selectedDate });
      setPlannedOutfits((prev) => ({
        ...prev,
        [selectedDate]: { items: suggestion, date: selectedDate },
      }));
      Alert.alert('Saved!', `Outfit saved for ${selectedDate}`);
      setSuggestion(null);
    } catch (err) {
      Alert.alert('Error', 'Failed to save planned outfit.');
    }
  };

  // Marked dates for the calendar
  const markedDates: Record<string, any> = useMemo(() => {
    const marks: Record<string, any> = {};
    Object.keys(plannedOutfits).forEach((date) => {
      marks[date] = { marked: true, dotColor: theme.primary };
    });
    if (selectedDate) {
      marks[selectedDate] = {
        ...(marks[selectedDate] || {}),
        selected: true,
        selectedColor: theme.primary,
      };
    }
    return marks;
  }, [plannedOutfits, selectedDate]);

  // Back button
  const BackButton = () => (
    <TouchableOpacity
      style={[styles.backButton, isTablet && styles.backButtonTablet]}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      <Ionicons name="arrow-back" size={isTablet ? 38 : 28} color={theme.black} />
    </TouchableOpacity>
  );

  const renderOutfitItem = ({ item }: { item: WardrobeItemWithScore }) => (
    <View style={styles.outfitItem}>
      <Text style={styles.outfitText}>
        • {item.category} – {item.color}
      </Text>
      {item.score != null && (
        <Text style={styles.scoreText}>Match Score: {(item.score * 100).toFixed(1)}%</Text>
      )}
    </View>
  );

  if (initializing) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const planned = selectedDate ? plannedOutfits[selectedDate]?.items : null;

  return (
    <View style={styles.container}>
      <BackButton />

      <Text style={[styles.header, isTablet && styles.headerTablet]}>Outfit Calendar</Text>

      <Calendar
        onDayPress={(day: DateData) => setSelectedDate(day.dateString)}
        markedDates={markedDates}
        style={[styles.calendar, isTablet && styles.calendarTablet]}
        theme={{
          selectedDayBackgroundColor: theme.primary,
          todayTextColor: theme.primary,
          arrowColor: theme.primary,
        }}
      />

      {/* Cap status and Pro upsell */}
      <View style={{ alignItems: 'center', marginBottom: isTablet ? 10 : 8 }}>
        <Text style={[styles.capNotice, isTablet && styles.capNoticeTablet]}>
          {isPro
            ? 'Unlimited calendar planning with Pro!'
            : `${Object.keys(plannedOutfits).length} / ${FREE_LIMITS.planner} planned events`}
        </Text>
        {!isPro && atFreeLimit && (
          <TouchableOpacity
            style={[styles.upgradeButton, isTablet && styles.upgradeButtonTablet]}
            onPress={() =>
              navigation.navigate('Subscription', {
                onProUpgrade: fetchProStatus,
              })
            }
          >
            <Text style={[styles.upgradeText, isTablet && styles.upgradeTextTablet]}>
              Go Pro for Unlimited Events
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {selectedDate ? (
        <View style={styles.section}>
          <Text style={[styles.selectedDateText, isTablet && styles.selectedDateTextTablet]}>
            Date: {selectedDate}
          </Text>

          {planned ? (
            <>
              <Text style={[styles.outfitSectionTitle, isTablet && styles.outfitSectionTitleTablet]}>
                Planned Outfit:
              </Text>
              <FlatList
                data={planned}
                keyExtractor={(item) => item.id}
                renderItem={renderOutfitItem}
                contentContainerStyle={styles.outfitList}
              />
            </>
          ) : suggestion ? (
            <>
              <Text style={[styles.outfitSectionTitle, isTablet && styles.outfitSectionTitleTablet]}>
                Suggested Outfit:
              </Text>
              <FlatList
                data={suggestion}
                keyExtractor={(item) => item.id}
                renderItem={renderOutfitItem}
                contentContainerStyle={styles.outfitList}
              />
              <TouchableOpacity
                style={[
                  styles.button,
                  loading && styles.disabledButton,
                  !canPlanMore && { opacity: 0.7 },
                  isTablet && styles.buttonTablet,
                ]}
                onPress={handleSaveOutfit}
                disabled={loading || !canPlanMore}
              >
                <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>
                  {canPlanMore ? 'Save Outfit' : 'Go Pro for More'}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[styles.button, loading && styles.disabledButton, isTablet && styles.buttonTablet]}
              onPress={handleSuggestOutfit}
              disabled={loading}
            >
              <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>Suggest Outfit</Text>
            </TouchableOpacity>
          )}

          {loading && <ActivityIndicator style={{ marginTop: 12 }} color={theme.primary} />}
        </View>
      ) : (
        <Text style={[styles.instruction, isTablet && styles.instructionTablet]}>
          Tap a date to view or plan an outfit.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: theme.white },

  backButton: {
    position: 'absolute',
    top: 12,
    left: 5,
    zIndex: 20,
    backgroundColor: theme.white,
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
  backButtonTablet: {
    top: 30,
    left: 28,
    padding: 12,
  },

  header: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginVertical: 10, marginTop: 36, color: theme.black },
  headerTablet: { fontSize: 34, marginTop: 60, marginBottom: 16 },

  calendar: { borderRadius: 12, marginBottom: 20 },
  calendarTablet: { marginHorizontal: 12, marginBottom: 28 },

  section: { marginTop: 10 },
  selectedDateText: { fontSize: 16, fontWeight: '600', marginBottom: 10, color: theme.black },
  selectedDateTextTablet: { fontSize: 20, marginBottom: 14 },

  instruction: { marginTop: 20, textAlign: 'center', fontSize: 16, color: theme.muted },
  instructionTablet: { fontSize: 20, marginTop: 28 },

  outfitSectionTitle: { fontSize: 16, fontWeight: 'bold', marginBottom: 6, color: theme.black },
  outfitSectionTitleTablet: { fontSize: 20, marginBottom: 10 },

  outfitList: { paddingBottom: 8 },
  outfitItem: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#f0f4fc',
    marginBottom: 8,
  },
  outfitText: { fontSize: 15, color: theme.black },
  scoreText: { fontSize: 12, color: theme.muted },

  button: {
    marginTop: 14,
    backgroundColor: theme.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonTablet: {
    paddingVertical: 18,
    borderRadius: 12,
  },
  disabledButton: {
    backgroundColor: '#9dc8fd',
  },
  buttonText: { color: theme.white, fontWeight: '600', fontSize: 16 },
  buttonTextTablet: { fontSize: 20, letterSpacing: 0.3 },

  capNotice: { color: theme.muted, fontSize: 14, marginBottom: 2 },
  capNoticeTablet: { fontSize: 18, marginBottom: 4 },

  upgradeButton: {
    marginTop: 10,
    backgroundColor: theme.primary,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 8,
    alignSelf: 'center',
  },
  upgradeButtonTablet: {
    paddingHorizontal: 44,
    paddingVertical: 18,
    borderRadius: 12,
    marginTop: 14,
  },
  upgradeText: { color: theme.white, fontWeight: 'bold', fontSize: 16, letterSpacing: 0.3, textAlign: 'center' },
  upgradeTextTablet: { fontSize: 20, letterSpacing: 0.4 },
});
