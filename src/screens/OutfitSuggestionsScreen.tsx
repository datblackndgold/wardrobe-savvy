// src/screens/OutfitSuggestionsScreen.tsx
import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  TextInput,
  Image,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import DropDownPicker from "react-native-dropdown-picker";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import AsyncStorage from "../utils/storage.ts";
import { auth, db } from "../firebase.ts";
import {
  collection,
  getDocs,
  addDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";
import Purchases from "react-native-purchases";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import {
  WardrobeItem,
  WardrobeItemWithScore,
  suggestOutfits,
} from "../utils/matching.ts";
import { generateOutfitExplanation } from "../utils/explanation.ts";
import { fetchWeather } from "../utils/weather.ts";
import { FREE_LIMITS } from "../utils/proLimits.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import { useUser } from "../context/UserContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";

// Debug helper (kept but silenced in prod)
import { getOpenWeatherKey } from "../utils/getOpenWeatherKey.ts";

const Toast = require("react-native-toast-message").default;
const EXPLAIN_LAUNCH_COUNT_KEY = "ws_explain_launch_count";

// Small helper to compare outfits (by item IDs)
const isSameOutfit = (a: { id?: string }[], b: { id?: string }[]) => {
  const norm = (arr: { id?: string }[]) =>
    arr
      .map((i) => i.id)
      .filter(Boolean)
      .sort()
      .join(",");
  return norm(a) === norm(b);
};

export default function OutfitSuggestionsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets(); // ✅ for Android bottom safe area
  const navigation = useNavigation<any>();
  const userId = auth.currentUser?.uid || undefined;

  const { profile, loadingProfile } = useUser();

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [firstLoad, setFirstLoad] = useState(true);
  const [suggestions, setSuggestions] = useState<WardrobeItemWithScore[][]>([]);
  const [occasion, setOccasion] = useState<string | null>(""); // "" => Any
  const [weather, setWeather] = useState<string | undefined>();
  const [loadingSuggestions, setLoadingSuggestions] = useState<boolean>(true);
  const [isPro, setIsPro] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  // City starts blank; auto-detect or use GPS path when blank
  const [city, setCity] = useState("");
  const [fetchingWeather, setFetchingWeather] = useState(false);
  const [weatherInfo, setWeatherInfo] = useState<{ condition: string; tempF: number; tempC: number } | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [outfitHistory, setOutfitHistory] = useState<any[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);
  const [explainOpen, setExplainOpen] = useState<boolean>(false);

  // ----- Occasion dropdown (DropDownPicker) -----
  const [occOpen, setOccOpen] = useState(false);
  const [occItems, setOccItems] = useState<{ label: string; value: string }[]>([
    { label: "Any Occasion", value: "" },
    { label: "Casual", value: "Casual" },
    { label: "Formal", value: "Formal" },
    { label: "Business", value: "Business" },
    { label: "Athletic", value: "Athletic" },
    { label: "Party", value: "Party" },
  ]);

  // ---------- one-time debug log (kept for dev only) ----------
  useEffect(() => {
    if (__DEV__) {
      const k = getOpenWeatherKey();
      console.log("[WS] OpenWeather key length:", k?.length, "last4:", k?.slice(-4));
    }
  }, []);
  // ------------------------------------------------------------

  // ------------ utilities ------------
  const averageScore = useCallback(
    (outfit: WardrobeItemWithScore[]) =>
      Math.round(
        (outfit.reduce((s, i) => s + (i.score ?? 0), 0) / Math.max(1, outfit.length)) * 100
      ),
    []
  );

  const ensureExplainOpenForFirstRuns = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(EXPLAIN_LAUNCH_COUNT_KEY);
      const count = raw ? parseInt(raw, 10) : 0;
      if (count < 3) {
        setExplainOpen(true);
        await AsyncStorage.setItem(EXPLAIN_LAUNCH_COUNT_KEY, String(count + 1));
      } else {
        setExplainOpen(false);
      }
    } catch {
      setExplainOpen(true);
    }
  }, []);

  const fetchProAndSavedCount = useCallback(async () => {
    try {
      const customerInfo = await Purchases.getCustomerInfo();
      setIsPro(!!customerInfo?.entitlements?.active?.["Pro"]);
    } catch {
      setIsPro(false);
    }
    if (userId) {
      const favRef = collection(doc(db, "users", userId), "favoritesOutfits");
      const snap = await getDocs(favRef);
      setSavedCount(snap.size);
    }
  }, [userId]);

  const fetchFeedbackHistory = useCallback(async () => {
    if (!userId) {
      setOutfitHistory([]);
      return;
    }
    const feedbackSnap = await getDocs(collection(doc(db, "users", userId), "outfitFeedback"));
    const history = feedbackSnap.docs.map((d) => ({
      outfitIds: (d.data().items || []).map((i: any) => i.id),
      date: d.data().createdAt?.toDate?.()
        ? d.data().createdAt.toDate().toISOString()
        : new Date().toISOString(),
      liked: d.data().liked,
      occasion: d.data().occasion,
    }));
    setOutfitHistory(history);
  }, [userId]);

  // ------------ effects ------------

  // Auto-detect city using device location (foreground)
  useEffect(() => {
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          return;
        }
        const loc = await Location.getCurrentPositionAsync({});
        // Small delay helps on a few Android OEMs
        await new Promise((r) => setTimeout(r, 50));
        const geocode = await Location.reverseGeocodeAsync({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });

        if (geocode.length > 0) {
          const detectedCity =
            geocode[0].city ||
            geocode[0].district ||
            geocode[0].subregion ||
            geocode[0].region ||
            "";
          if (detectedCity) setCity(detectedCity);
        }
      } catch (e) {
        console.warn("Location lookup failed:", e);
      }
    })();
  }, []);

  // Pro status refresh on focus
  useFocusEffect(
    useCallback(() => {
      fetchProAndSavedCount();
    }, [fetchProAndSavedCount])
  );

  // Also fetch Pro on initial mount (cold start correctness)
  useEffect(() => {
    fetchProAndSavedCount();
  }, [fetchProAndSavedCount]);

  // First-run explanation
  useEffect(() => {
    ensureExplainOpenForFirstRuns();
  }, [ensureExplainOpenForFirstRuns]);

  // Live wardrobe subscription (inject Firestore doc id)
  useEffect(() => {
    if (!userId) {
      setWardrobe([]);
      setFirstLoad(false);
      return;
    }
    const q = query(collection(db, "users", userId, "wardrobeItems"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items: WardrobeItem[] = snapshot.docs.map((d) => ({
          id: d.id, // ✅ ensure we always have an ID, even if not stored in doc
          ...(d.data() as any),
        }));
        setWardrobe(items);
        setFirstLoad(false);
      },
      (err) => {
        Toast.show({ type: "error", text1: "Error loading wardrobe", text2: String(err) });
        setFirstLoad(false);
      }
    );
    return () => unsub();
  }, [userId]);

  // Feedback history re-load
  useEffect(() => {
    fetchFeedbackHistory();
  }, [fetchFeedbackHistory, userId, occasion]);

  // Suggest outfits whenever inputs change
  const skinTone = profile?.skinTone || "";
  const bodyType = profile?.bodyType || "";

  useEffect(() => {
    if (!userId || !skinTone || !bodyType || wardrobe.length === 0) {
      setSuggestions([]);
      setLoadingSuggestions(false);
      return;
    }
    setLoadingSuggestions(true);
    (async () => {
      try {
        const results = await suggestOutfits(
          wardrobe,
          skinTone,
          bodyType,
          (occasion || undefined) as string | undefined,
          weather,
          outfitHistory
        );
        setSuggestions(results);
      } catch (err) {
        Toast.show({ type: "error", text1: "Error generating suggestions", text2: String(err) });
      } finally {
        setLoadingSuggestions(false);
      }
    })();
  }, [userId, skinTone, bodyType, wardrobe, occasion, weather, outfitHistory, refreshTick]);

  // ------------ actions ------------

  const saveOutfit = async (outfit: WardrobeItemWithScore[]) => {
    if (!userId) return;
    if (!isPro && savedCount >= FREE_LIMITS.savedOutfits) {
      Toast.show({
        type: "info",
        text1: `You can save up to ${FREE_LIMITS.savedOutfits} outfits for free.`,
        text2: "Upgrade to Pro for unlimited saved outfits.",
      });
      return;
    }
    const validItems = outfit.filter(
      (item) =>
        item.id && item.category && item.color && item.imageUrl && typeof item.score === "number"
    );
    if (validItems.length === 0) {
      Toast.show({ type: "error", text1: "Cannot save outfit", text2: "Missing fields." });
      return;
    }

    try {
      // Client-side duplicate guard
      const favRef = collection(doc(db, "users", userId), "favoritesOutfits");
      const existingSnap = await getDocs(favRef);
      const duplicate = existingSnap.docs.some((d) =>
        isSameOutfit(validItems, (d.data().items || []) as any[])
      );
      if (duplicate) {
        Toast.show({
          type: "info",
          text1: "Already saved",
          text2: "This outfit is already in your favorites.",
        });
        return;
      }

      await addDoc(favRef, { items: validItems, createdAt: serverTimestamp() }); // ✅ server time
      setSavedCount((count) => count + 1);
      Toast.show({ type: "success", text1: "Outfit saved to favorites!" });
    } catch (err) {
      Toast.show({ type: "error", text1: "Error saving outfit", text2: String(err) });
    }
  };

  const submitFeedback = async (outfit: WardrobeItemWithScore[], liked: boolean) => {
    if (!userId) return;
    const validItems = outfit
      .filter((item) => item.id && item.category && item.color)
      .map((item) => ({
        id: item.id,
        category: item.category,
        color: item.color,
      }));
    if (validItems.length === 0) {
      Toast.show({ type: "error", text1: "Cannot submit feedback", text2: "Missing fields." });
      return;
    }
    try {
      const feedbackRef = collection(doc(db, "users", userId), "outfitFeedback");
      await addDoc(feedbackRef, {
        items: validItems,
        liked,
        occasion: occasion || null,
        createdAt: serverTimestamp(), // ✅ server time
      });
      await fetchFeedbackHistory();
      Toast.show({
        type: "success",
        text1: "Thanks for your feedback!",
        text2: liked ? "You liked this outfit." : "You disliked this outfit.",
      });
    } catch (err) {
      Toast.show({ type: "error", text1: "Error submitting feedback", text2: String(err) });
    }
  };

  // ✅ Use the shared util for GPS too (single source of truth)
  const fetchWeatherFromGPS = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission needed", "Location permission was denied.");
        throw new Error("Location permission denied");
      }

      const pos = await Location.getCurrentPositionAsync({});
      const { main, tempF, tempC } = await fetchWeather({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
      });

      setWeatherInfo({ condition: main, tempF, tempC });
      setWeather(main);

      // Optionally set detected city name without blocking the UI
      try {
        const geocode = await Location.reverseGeocodeAsync({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        const detectedCity =
          geocode[0]?.city ||
          geocode[0]?.district ||
          geocode[0]?.subregion ||
          geocode[0]?.region ||
          "";
        if (detectedCity) setCity((prev) => prev || detectedCity);
      } catch {
        // ignore reverse geocode failures
      }
    } catch (e: any) {
      setWeatherError(e?.message || "Weather unavailable");
    }
  };

  const handleFetchWeather = async () => {
    setFetchingWeather(true);
    setWeatherError(null);
    setWeatherInfo(null);

    try {
      if (!city.trim()) {
        await fetchWeatherFromGPS(); // ➜ use GPS path when input is empty
      } else {
        const { main, tempF, tempC } = await fetchWeather({ city });
        setWeatherInfo({ condition: main, tempF, tempC });
        setWeather(main);
      }
    } catch (err: any) {
      setWeatherError(err.message || "Weather unavailable");
    } finally {
      setFetchingWeather(false);
    }
  };

  // ------------ subcomponents ------------

  const BackButton = () => (
    <SecondaryButton
      title="← Back"
      onPress={() => navigation.goBack()}
      style={{ marginBottom: t.spacing(4), alignSelf: "flex-start" }}
    />
  );

  const OutfitImage: React.FC<{ uri: string }> = ({ uri }) => {
    const [imgLoading, setImgLoading] = useState(true);
    const [imgError, setImgError] = useState(false);
    return (
      <View style={{ marginRight: t.spacing(2), justifyContent: "center", alignItems: "center" }}>
        {imgLoading && !imgError && <ActivityIndicator size="small" style={{ position: "absolute" }} />}
        {imgError ? (
          <View
            style={{
              width: 90,
              height: 90,
              borderRadius: t.radius.sm,
              backgroundColor: t.colors.muted,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Ionicons name="image" size={28} color={t.colors.white} />
          </View>
        ) : (
          <Image
            source={{ uri }}
            onLoadEnd={() => setImgLoading(false)}
            onError={() => {
              setImgError(true);
              setImgLoading(false);
            }}
            style={{
              width: 90,
              height: 90,
              borderRadius: t.radius.sm,
              backgroundColor: t.colors.background,
            }}
          />
        )}
      </View>
    );
  };

  // ------------ early exits / gates ------------

  if (loadingProfile || firstLoad) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.background, alignItems: "center", justifyContent: "center" }}
        edges={["top", "left", "right", "bottom"]} // include bottom
      >
        <ActivityIndicator size="large" color={t.colors.primary} />
      </SafeAreaView>
    );
    }

  if (!profile?.skinTone || !profile?.bodyType) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right", "bottom"]}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          enabled={Platform.OS === "ios"} // ✅ stabilize Android layouts
        >
          <View style={{ flex: 1, padding: t.spacing(6) }}>
            <BackButton />
            <Text style={[t.textStyles.h2, { marginTop: t.spacing(10), color: t.colors.textPrimary }]}>
              Please complete your profile (skin tone and body type) to get outfit suggestions.
            </Text>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ------------ helpers for keys ------------
  const keyForOutfit = (outfit: WardrobeItemWithScore[], idx: number) => {
    const seed = outfit
      .map((i) => i?.id)
      .filter(Boolean)
      .slice(0, 3)
      .join("-");
    return seed.length ? `of-${seed}` : `of-idx-${idx}`;
  };

  // ------------ main render ------------
  const mainData: WardrobeItemWithScore[][] =
    loadingSuggestions || suggestions.length === 0
      ? []
      : isPro
      ? suggestions
      : suggestions.slice(0, 1);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        enabled={Platform.OS === "ios"} // ✅ Android stays stable
      >
        <FlatList
          data={mainData}
          keyExtractor={(outfit, index) => keyForOutfit(outfit, index)}
          keyboardShouldPersistTaps="handled"     // ✅ fixes scroll lock when keyboard up
          nestedScrollEnabled                      // ✅ Android nested scroll stability
          contentContainerStyle={{
            flexGrow: 1,                           // ✅ allow scrolling in all states
            padding: t.spacing(6),
            paddingBottom: (t.spacing(10) ?? 0) + insets.bottom + t.spacing(4), // ✅ keep footer above nav bar
            backgroundColor: t.colors.background,
          }}
          ListHeaderComponent={
            <View>
              <BackButton />

              {/* Weather */}
              <Text style={[t.textStyles.h2, { marginTop: t.spacing(6), color: t.colors.textPrimary }]}>
                🌤️ Weather-based suggestions (optional)
              </Text>
              <TextInput
                value={city}
                onChangeText={setCity}
                placeholder="Enter city (or leave blank to use GPS)"
                placeholderTextColor={t.colors.textSecondary}
                style={{
                  backgroundColor: t.colors.white,
                  borderRadius: t.radius.sm,
                  paddingHorizontal: t.spacing(3),
                  paddingVertical: t.spacing(2),
                  marginTop: t.spacing(2),
                  color: t.colors.textPrimary,
                  borderWidth: 1,
                  borderColor: t.colors.muted,
                }}
              />
              <PrimaryButton
                title={
                  fetchingWeather
                    ? "Fetching..."
                    : city.trim()
                    ? "Get Weather"
                    : "Use My Location & Get Weather"
                }
                onPress={handleFetchWeather}
                disabled={fetchingWeather}
                style={{ marginTop: t.spacing(3), marginBottom: t.spacing(2) }}
              />
              {weatherInfo && (
                <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>
                  {weatherInfo.condition} – {Math.round(weatherInfo.tempF)}°F / {Math.round(weatherInfo.tempC)}°C
                </Text>
              )}
              {!!weatherError && (
                <Text style={[t.textStyles.body, { color: t.colors.danger }]}>{weatherError}</Text>
              )}

              {/* Occasion */}
              <Text
                style={[
                  t.textStyles.small,
                  { marginTop: t.spacing(4), marginBottom: t.spacing(1), color: t.colors.textSecondary },
                ]}
              >
                Occasion
              </Text>

              {/* zIndex helps dropdown appear above content on Android */}
              <View style={{ zIndex: 1000, marginBottom: t.spacing(4) }}>
                <DropDownPicker<string>
                  open={occOpen}
                  value={occasion}
                  items={occItems}
                  setOpen={setOccOpen}
                  setValue={setOccasion}
                  setItems={setOccItems}
                  onChangeValue={(val) => setOccasion((val as string) ?? "")}
                  placeholder="Any Occasion"
                  listMode="MODAL"
                  modalTitle="Select occasion"
                  modalProps={{ animationType: "slide" }}
                  theme="LIGHT"
                  style={{
                    borderColor: t.colors.muted,
                    backgroundColor: t.colors.white,
                    minHeight: 48,
                  }}
                  dropDownContainerStyle={{
                    borderColor: t.colors.muted,
                    backgroundColor: t.colors.white,
                  }}
                  textStyle={{ color: t.colors.textPrimary }}
                  placeholderStyle={{ color: t.colors.textSecondary }}
                  ArrowDownIconComponent={() => (
                    <Ionicons name="chevron-down" size={18} color={t.colors.textPrimary} />
                  )}
                  ArrowUpIconComponent={() => (
                    <Ionicons name="chevron-up" size={18} color={t.colors.textPrimary} />
                  )}
                  TickIconComponent={() => <Ionicons name="checkmark" size={16} color={t.colors.primary} />}
                  CloseIconComponent={() => <Ionicons name="close" size={18} color={t.colors.textPrimary} />}
                />
              </View>

              <PrimaryButton
                title="🔄 Refresh Outfit Suggestions"
                onPress={() => {
                  setLoadingSuggestions(true);
                  setSuggestions([]);
                  fetchFeedbackHistory();
                  setRefreshTick((tck) => tck + 1);
                }}
                disabled={loadingSuggestions}
                style={{ marginBottom: t.spacing(2) }}
              />

              {/* Loading / empty states shown above the list items */}
              {loadingSuggestions && (
                <ActivityIndicator size="large" style={{ marginTop: t.spacing(4) }} color={t.colors.primary} />
              )}

              {!loadingSuggestions && suggestions.length === 0 && (
                <Text style={[t.textStyles.body, { color: t.colors.textPrimary, marginTop: t.spacing(2) }]}>
                  No suggestions available. Try adding at least a top, bottom, and accessory.
                </Text>
              )}

              {/* Free banner */}
              {!isPro && !loadingSuggestions && suggestions.length > 0 && (
                <Text style={[t.textStyles.h3, { marginVertical: t.spacing(4), color: t.colors.textPrimary }]}>
                  Free Preview: Example Suggestion
                </Text>
              )}
            </View>
          }
          renderItem={({ item: outfit }) => {
            if (loadingSuggestions || suggestions.length === 0) return null;

            const explanation = generateOutfitExplanation(
              outfit.map((i) => ({
                category: i.category,
                color: i.color,
                score: i.score,
              })),
              profile?.skinTone || "",
              profile?.bodyType || "",
              occasion || undefined,
              weather
            );
            const matchPct = averageScore(outfit);

            return (
              <View
                style={{
                  backgroundColor: t.colors.white,
                  borderRadius: t.radius.md,
                  padding: t.spacing(4),
                  marginTop: t.spacing(4),
                  borderWidth: 1,
                  borderColor: t.colors.muted,
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>
                    Match Quality: {matchPct}%
                  </Text>

                  {isPro && (
                    <TouchableOpacity onPress={() => setExplainOpen((v) => !v)}>
                      <Text style={[t.textStyles.button, { color: t.colors.accent }]}>
                        {explainOpen ? "Hide" : "Why this outfit?"}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {(isPro ? explainOpen : true) && (
                  <Text style={[t.textStyles.body, { marginVertical: t.spacing(2), color: t.colors.textPrimary }]}>
                    {explanation}
                  </Text>
                )}

                <FlatList
                  data={outfit}
                  horizontal
                  renderItem={({ item }) => <OutfitImage uri={item.imageUrl} />}
                  keyExtractor={(item, idx) => `${item.id || "noid"}-${idx}`}
                  showsHorizontalScrollIndicator={false}
                />

                <View
                  style={{
                    flexDirection: "row",
                    marginTop: t.spacing(3),
                    justifyContent: "space-between",
                  }}
                >
                  <SecondaryButton title="👍 Like" onPress={() => submitFeedback(outfit, true)} />
                  <SecondaryButton title="👎 Dislike" onPress={() => submitFeedback(outfit, false)} />
                  <PrimaryButton title="💾 Save" onPress={() => saveOutfit(outfit)} />
                </View>
              </View>
            );
          }}
          ListFooterComponent={
            !isPro && !loadingSuggestions && suggestions.length > 0 ? (
              // Wrap footer so it never sits under Android nav bar
              <View style={{ paddingBottom: insets.bottom + t.spacing(4) }}>
                <PrimaryButton
                  title="✨ Go Pro"
                  onPress={() => navigation.navigate("Subscription")}
                  style={{ marginTop: t.spacing(4) }}
                />
              </View>
            ) : null
          }
          showsVerticalScrollIndicator={false}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
