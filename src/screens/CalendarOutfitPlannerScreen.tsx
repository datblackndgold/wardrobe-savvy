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
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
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

// RevenueCat thin wrappers
import {
  ensureConfigured,
  getCustomerInfo as rcGetCustomerInfo,
  addCustomerInfoUpdateListener,
} from "../utils/purchases.ts";

const screenWidth = Dimensions.get("window").width;
const isTablet = screenWidth >= 768;

type RouteParams = {
  onProUpgrade?: () => void;
};

type PlannedOutfitDoc = { items: WardrobeItemWithScore[]; date: string };

function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function CalendarOutfitPlannerScreen() {
  const t = useTheme();
  const uid = auth.currentUser?.uid;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { onProUpgrade } = (route.params || {}) as RouteParams;

  const [selectedDate, setSelectedDate] = useState<string>("");
  const [plannedOutfits, setPlannedOutfits] = useState<
    Record<string, PlannedOutfitDoc>
  >({});
  const [suggestion, setSuggestion] = useState<WardrobeItemWithScore[] | null>(
    null
  );
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [initializing, setInitializing] = useState(true);

  // --- RevenueCat / Pro status ---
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

  // Listen for entitlement updates
  useEffect(() => {
    ensureConfigured();
    const remove = addCustomerInfoUpdateListener((info) => {
      const pro = !!info?.entitlements?.active?.["Pro"];
      setIsPro(pro);
      if (pro && typeof onProUpgrade === "function") {
        try {
          onProUpgrade();
        } catch {}
      }
    });
    return () => {
      try {
        remove && remove();
      } catch {}
    };
  }, [onProUpgrade]);

  // Route callback pattern (if SubscriptionScreen returns)
  useEffect(() => {
    if (route.params && typeof (route.params as any).onProUpgrade === "function") {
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
    const plansRef = collection(db, "users", uid, "plannedOutfits");
    const snapshot = await getDocs(plansRef);
    const plans: Record<string, PlannedOutfitDoc> = {};
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as any;
      plans[docSnap.id] = {
        items: Array.isArray(data.items) ? data.items : [],
        date: data.date || docSnap.id,
      };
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
      const wardSnap = await getDocs(collection(db, "users", uid, "wardrobeItems"));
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
      const userRef = doc(db, "users", uid);
      const userSnap = await getDoc(userRef);
      const skinTone = userSnap.exists() ? userSnap.data().skinTone || "Medium" : "Medium";
      const bodyType = userSnap.exists() ? userSnap.data().bodyType || "Athletic" : "Athletic";
      if (wardrobe.length === 0) {
        Alert.alert("No items", "Add wardrobe items first to get suggestions.");
        setLoading(false);
        return;
      }
      const results = await suggestOutfits(wardrobe, skinTone, bodyType);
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

  // Save (or update) a planned outfit for the selected date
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
      await setDoc(ref, { items: suggestion, date: selectedDate });
      setPlannedOutfits((prev) => ({
        ...prev,
        [selectedDate]: { items: suggestion, date: selectedDate },
      }));
      Alert.alert("Saved!", `Outfit saved for ${selectedDate}`);
      setSuggestion(null);
    } catch (err) {
      Alert.alert("Error", "Failed to save planned outfit.");
    }
  };

  // Remove a planned outfit for the selected date
  const handleRemovePlanned = async () => {
    if (!uid || !selectedDate || !plannedOutfits[selectedDate]) return;
    try {
      await deleteDoc(doc(db, "users", uid, "plannedOutfits", selectedDate));
      setPlannedOutfits((prev) => {
        const { [selectedDate]: _, ...rest } = prev;
        return rest;
      });
      Alert.alert("Removed", `Removed planned outfit for ${selectedDate}`);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to remove planned outfit.");
    }
  };

  // Marked dates for the calendar
  const markedDates: Record<string, any> = useMemo(() => {
    const marks: Record<string, any> = {};
    Object.keys(plannedOutfits).forEach((date) => {
      marks[date] = { marked: true, dotColor: t.colors.primary };
    });
    if (selectedDate) {
      marks[selectedDate] = {
        ...(marks[selectedDate] || {}),
        selected: true,
        selectedColor: t.colors.primary,
      };
    }
    return marks;
  }, [plannedOutfits, selectedDate, t.colors.primary]);

  // Back button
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

  if (initializing) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.background, alignItems: "center", justifyContent: "center" }}
        edges={["top", "left", "right"]}
      >
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={t.colors.primary} />
      </SafeAreaView>
    );
  }

  const planned = selectedDate ? plannedOutfits[selectedDate]?.items : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right"]}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: t.colors.background }}>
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

        <View
          style={{
            marginHorizontal: isTablet ? t.spacing(2) : t.spacing(0),
            marginBottom: isTablet ? t.spacing(2) : t.spacing(2),
          }}
        >
          <Calendar
            onDayPress={(day: DateData) => {
              setSuggestion(null);
              setSelectedDate(day.dateString);
            }}
            markedDates={markedDates}
            style={{
              borderRadius: t.radius.lg,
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
          />
        </View>

        {/* Cap status and Pro upsell */}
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

        {selectedDate ? (
          <View style={{ paddingHorizontal: t.spacing(2), paddingBottom: t.spacing(3), flex: 1 }}>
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

            {planned ? (
              <>
                <Text
                  style={[
                    t.textStyles.body,
                    {
                      color: t.colors.textSecondary,
                      marginBottom: t.spacing(1),
                      fontWeight: "600",
                    },
                  ]}
                >
                  Planned Outfit:
                </Text>
                <FlatList
                  data={planned}
                  keyExtractor={(item) => item.id}
                  renderItem={renderOutfitItem}
                  contentContainerStyle={{ paddingBottom: t.spacing(1) }}
                  showsVerticalScrollIndicator={false}
                />
                <View style={{ flexDirection: "row", gap: t.spacing(1), marginTop: t.spacing(1) }}>
                  <SecondaryButton
                    title="Suggest New"
                    onPress={handleSuggestOutfit}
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
                    {
                      color: t.colors.textSecondary,
                      marginBottom: t.spacing(1),
                      fontWeight: "600",
                    },
                  ]}
                >
                  Suggested Outfit:
                </Text>
                <FlatList
                  data={suggestion}
                  keyExtractor={(item) => item.id}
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
                onPress={handleSuggestOutfit}
                disabled={loading}
              />
            )}

            {loading && (
              <ActivityIndicator style={{ marginTop: t.spacing(1) }} color={t.colors.primary} />
            )}
          </View>
        ) : (
          <Text
            style={[
              t.textStyles.body,
              {
                marginTop: t.spacing(2),
                textAlign: "center",
                color: t.colors.textSecondary,
                paddingHorizontal: t.spacing(3),
              },
            ]}
          >
            Tap a date to view or plan an outfit.
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  outfitItem: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
});
