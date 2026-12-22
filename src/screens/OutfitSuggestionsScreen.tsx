// src/screens/OutfitSuggestionsScreen.tsx
import React, { useState, useEffect, useCallback, useMemo } from "react";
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
  Switch,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import DropDownPicker, { ItemType } from "react-native-dropdown-picker";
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
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import {
  WardrobeItem,
  WardrobeItemWithScore,
  suggestOutfits,
} from "../utils/matching.ts";
import { generateOutfitExplanation } from "../utils/explanation.ts";
import {
  fetchWeather,
  fetchWeatherByLatLon,
  searchCityWorldwide,
  GeoResult,
} from "../utils/weather.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import { useUser } from "../context/UserContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";
import { getOpenWeatherKey } from "../utils/getOpenWeatherKey.ts";
import { saveOutfitToFavorites } from "../utils/saveOutfit.ts";
import { awardXpSaveOutfit, awardXpFeedback } from "../utils/awardXp.ts";
import { normalizeWardrobeItem } from "../utils/wardrobeCatalog.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { itemUsage, parseStyleBrief } from "../features/studio/model.ts";

const Toast = require("react-native-toast-message").default;
const EXPLAIN_LAUNCH_COUNT_KEY = "ws_explain_launch_count";

// Accept deep-link params from Suggested Changes panel
type DeepLinkReason = "unused" | "weather";
type OutfitSuggestionsRouteParams = {
  seedItemIds?: string[];
  reason?: DeepLinkReason;
  allowedItemIds?: string[];
  collectionName?: string;
};

type OccValue = "" | "Casual" | "Formal" | "Business" | "Athletic" | "Party";

export default function OutfitSuggestionsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  // Route params are optional; keep forgiving even if RootStack types aren’t updated yet.
  const route =
    useRoute<RouteProp<Record<string, OutfitSuggestionsRouteParams>, string>>();
  const initialSeedIds = (route.params?.seedItemIds ?? []).filter(Boolean);
  const initialReason = route.params?.reason;

  const { user } = useAuth();
  const userId = user?.uid;
  const { profile, loadingProfile } = useUser();

  const studio = useStudio();
  const firstLoad = studio.loading;
  const wardrobe = useMemo(() => {
    const allowed = route.params?.allowedItemIds;
    return studio.items.filter((item) => !allowed || allowed.includes(item.id)).map((item) => ({
      ...item, wearCount: itemUsage(item, studio.usageLogs).wears,
    }));
  }, [studio.items, studio.usageLogs, route.params?.allowedItemIds]);
  const [briefInput, setBriefInput] = useState("");
  const [styleBrief, setStyleBrief] = useState("");
  const [preferUnderused, setPreferUnderused] = useState(true);
  const [suggestions, setSuggestions] = useState<WardrobeItemWithScore[][]>([]);
  const [occasion, setOccasion] = useState<OccValue>("");
  const [weather, setWeather] = useState<string | undefined>();
  const [loadingSuggestions, setLoadingSuggestions] = useState<boolean>(true);
  const [isPro, setIsPro] = useState(false);

  // Focus from deep-linking (Suggested Changes → “Show outfits”)
  const [focusedIds, setFocusedIds] = useState<string[]>(initialSeedIds);
  const [focusReason, setFocusReason] = useState<DeepLinkReason | undefined>(
    initialReason
  );
  const [filterFocusedOnly, setFilterFocusedOnly] = useState<boolean>(
    initialSeedIds.length > 0
  );

  // City text input; blank = use GPS path
  const [city, setCity] = useState("");
  const [fetchingWeather, setFetchingWeather] = useState(false);
  const [weatherInfo, setWeatherInfo] = useState<{
    condition: string;
    tempF: number;
    tempC: number;
  } | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // User control to make weather truly optional
  const [useWeatherFilter, setUseWeatherFilter] = useState<boolean>(true);

  // Worldwide search/disambiguation UI
  const [searchingCities, setSearchingCities] = useState(false);
  const [cityResults, setCityResults] = useState<GeoResult[]>([]);

  const [outfitHistory, setOutfitHistory] = useState<any[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);
  const [explainOpen, setExplainOpen] = useState<boolean>(false);

  // ----- Occasion dropdown (DropDownPicker) -----
  const occItems = useMemo<ItemType<string>[]>(
    () => [
      { label: "Any Occasion", value: "" },
      { label: "Casual", value: "Casual" },
      { label: "Formal", value: "Formal" },
      { label: "Business", value: "Business" },
      { label: "Athletic", value: "Athletic" },
      { label: "Party", value: "Party" },
    ],
    []
  );
  const [occOpen, setOccOpen] = useState(false);

  // ---------- debug (dev only) ----------
  useEffect(() => {
    if (__DEV__) {
      const k = getOpenWeatherKey();
      console.log("[WS] OpenWeather key length:", k?.length, "last4:", k?.slice(-4));
    }
  }, []);
  // --------------------------------------

  // ------------ utilities ------------
  const averageScore = useCallback(
    (outfit: WardrobeItemWithScore[]) =>
      Math.round(
        (outfit.reduce((s, i) => s + (i.score ?? 0), 0) / Math.max(1, outfit.length)) * 100
      ),
    []
  );

  const containsAnyFocused = useCallback(
    (outfit: WardrobeItemWithScore[]) =>
      focusedIds.length > 0 && outfit.some((i) => i.id && focusedIds.includes(i.id)),
    [focusedIds]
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

  const fetchProStatus = useCallback(async () => {
    try {
      const info = await Purchases.getCustomerInfo();
      const active = (info as any)?.entitlements?.active || {};
      const hasPro = Object.keys(active).some((k) => k.toLowerCase() === "pro");
      setIsPro(hasPro);
    } catch {
      setIsPro(false);
    }
  }, []);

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
    if (auth.currentUser?.uid === userId) setOutfitHistory(history);
  }, [userId]);

  // When route params change (e.g., user taps a tip again), refresh focus
  useEffect(() => {
    const newSeeds = (route.params?.seedItemIds ?? []).filter(Boolean);
    const newReason = route.params?.reason;
    setFocusedIds(newSeeds);
    setFocusReason(newReason);
    setFilterFocusedOnly(newSeeds.length > 0);
  }, [route.params?.seedItemIds, route.params?.reason]);

  // ------------ effects ------------

  // Pro status refresh on mount
  useEffect(() => {
    fetchProStatus();
  }, [fetchProStatus]);

  // First-run explanation
  useEffect(() => {
    ensureExplainOpenForFirstRuns();
  }, [ensureExplainOpenForFirstRuns]);

  // Feedback history re-load
  useEffect(() => {
    setOutfitHistory([]);
    fetchFeedbackHistory().catch(() => {
      Toast.show({ type: "info", text1: "Feedback history unavailable",
        text2: "You can still generate outfits from your wardrobe." });
    });
  }, [fetchFeedbackHistory, userId, occasion]);

  // Suggest outfits whenever inputs change
  const skinTone = profile?.skinTone || "";
  const bodyType = profile?.bodyType || "";
  useEffect(() => {
    let cancelled = false;
    if (!userId || wardrobe.length === 0) {
      setSuggestions([]);
      setLoadingSuggestions(false);
      return;
    }
    setLoadingSuggestions(true);
    (async () => {
      try {
        const effectiveWeather = useWeatherFilter ? weather : undefined;
        const results = await suggestOutfits(
          wardrobe,
          skinTone,
          bodyType,
          (occasion || undefined) as string | undefined,
          effectiveWeather,
          outfitHistory,
          { seedItemIds: filterFocusedOnly ? focusedIds : [], styleBrief, preferUnderused },
        );
        if (!cancelled) setSuggestions(results);
      } catch (err) {
        if (cancelled) return;
        setSuggestions([]);
        Toast.show({
          type: "error",
          text1: "Error generating suggestions",
          text2: String(err),
        });
      } finally {
        if (!cancelled) setLoadingSuggestions(false);
      }
    })();
    return () => { cancelled = true; };
  }, [
    userId,
    skinTone,
    bodyType,
    wardrobe,
    occasion,
    weather,
    outfitHistory,
    useWeatherFilter,
    refreshTick,
    styleBrief,
    preferUnderused,
    filterFocusedOnly,
    focusedIds,
  ]);

  // ----- Post-process suggestions for deep-link focus (reorder / filter) -----
  const processedSuggestions = useMemo(() => {
    if (!suggestions.length) return [];
    const arr = suggestions.slice();

    const filtered =
      filterFocusedOnly && focusedIds.length ? arr.filter((o) => containsAnyFocused(o)) : arr;

    const sorted = filtered.sort((a, b) => {
      const aHas = containsAnyFocused(a) ? 1 : 0;
      const bHas = containsAnyFocused(b) ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return averageScore(b) - averageScore(a);
    });

    return sorted;
  }, [suggestions, focusedIds, filterFocusedOnly, containsAnyFocused, averageScore]);

  // Gate by Pro/free after focus processing
  const mainData: WardrobeItemWithScore[][] = useMemo(
    () =>
      loadingSuggestions || processedSuggestions.length === 0
        ? []
        : isPro
          ? processedSuggestions
          : processedSuggestions.slice(0, 1),
    [loadingSuggestions, processedSuggestions, isPro]
  );

  const keyForOutfit = useCallback((outfit: WardrobeItemWithScore[], idx: number) => {
    const seed = outfit
      .map((i) => i?.id)
      .filter(Boolean)
      .sort()
      .join("-");
    return seed.length ? `of-${seed}` : `of-idx-${idx}`;
  }, []);

  // ------------ actions ------------

  const saveOutfit = async (outfit: WardrobeItemWithScore[]) => {
    if (!userId) {
      Toast.show({
        type: "info",
        text1: "Sign in to save outfits",
        text2: "Create an account or use Guest Mode to keep your outfits.",
      });
      return;
    }

    const items: WardrobeItem[] = outfit
      .filter((i) => i.id && i.category && i.color && i.imageUrl)
      .map((i) => ({
        id: i.id!,
        imageUrl: i.imageUrl!,
        category: i.category!,
        color: i.color!,
        // score is 0..1 in matching.ts; saveOutfit.ts will normalize
        confidence: typeof i.score === "number" ? i.score : undefined,
      }));

    if (items.length === 0) {
      Toast.show({
        type: "error",
        text1: "Cannot save outfit",
        text2: "Missing fields.",
      });
      return;
    }

    const tags = [
      occasion ? occasion.toLowerCase() : "",
      weather ? weather.toLowerCase() : "",
      focusReason ? `focus:${focusReason}` : "",
    ].filter(Boolean);

    const override = averageScore(outfit); // 0..100

    try {
      const docId = await saveOutfitToFavorites(items, {
        name: "Saved outfit",
        tags,
        season: "all",
        confidenceOverride: override,
      });

      Toast.show({
        type: "success",
        text1: "Outfit saved!",
        text2: "Check it in your Saved Outfits.",
      });

      // XP for saving an outfit
      try {
        const xpRes = await awardXpSaveOutfit({
          screen: "OutfitSuggestionsScreen",
          outfitSize: items.length,
          docId,
        });
        const gained = (xpRes as any)?.newXp ?? 0;
        if (gained > 0) {
          Toast.show({
            type: "success",
            text1: `+${gained} XP`,
            text2: "You earned XP for saving an outfit.",
          });
        }
      } catch (xpErr: any) {
        console.log("[XP] save_outfit error:", xpErr);
        const msg = xpErr?.message || "Could not update XP for this action.";
        Toast.show({
          type: "info",
          text1: "XP not added",
          text2: msg,
        });
      }
    } catch (err: any) {
      Toast.show({
        type: "error",
        text1: "Error saving outfit",
        text2: String(err?.message || err),
      });
    }
  };

  const submitFeedback = async (outfit: WardrobeItemWithScore[], liked: boolean) => {
    if (!userId) {
      Toast.show({
        type: "info",
        text1: "Sign in to give feedback",
        text2: "Create an account or use Guest Mode to track your style.",
      });
      return;
    }

    const validItems = outfit
      .filter((item) => item.id && item.category && item.color)
      .map((item) => ({
        id: item.id,
        category: item.category,
        color: item.color,
      }));

    if (validItems.length === 0) {
      Toast.show({
        type: "error",
        text1: "Cannot submit feedback",
        text2: "Missing fields.",
      });
      return;
    }

    try {
      const feedbackRef = collection(doc(db, "users", userId), "outfitFeedback");
      await addDoc(feedbackRef, {
        items: validItems,
        liked,
        occasion: occasion || null,
        createdAt: serverTimestamp(),
      });
      await fetchFeedbackHistory();

      Toast.show({
        type: "success",
        text1: "Thanks for your feedback!",
        text2: liked ? "You liked this outfit." : "You disliked this outfit.",
      });

      // XP for feedback
      try {
        const xpRes = await awardXpFeedback({
          source: "OutfitSuggestionsScreen",
          liked,
        });
        const gained = (xpRes as any)?.newXp ?? 0;
        if (gained > 0) {
          Toast.show({
            type: "success",
            text1: `+${gained} XP`,
            text2: "You earned XP for giving feedback.",
          });
        }
      } catch (xpErr: any) {
        console.log("[XP] feedback error:", xpErr);
        const msg = xpErr?.message || "Could not update XP for this action.";
        Toast.show({
          type: "info",
          text1: "XP not added",
          text2: msg,
        });
      }
    } catch (err) {
      Toast.show({
        type: "error",
        text1: "Error submitting feedback",
        text2: String(err),
      });
    }
  };

  // GPS path (uses worldwide fetchWeather({ lat, lon }))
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

      // Try to show a city label (non-blocking)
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
        /* ignore */
      }
    } catch (e: any) {
      setWeatherError(e?.message || "Weather unavailable");
    }
  };

  // Search cities worldwide and show a result list
  const onSearchCities = async () => {
    const q = city.trim();
    if (!q) {
      setCityResults([]);
      return;
    }
    setSearchingCities(true);
    setWeatherError(null);
    try {
      const results = await searchCityWorldwide(q, 8);
      setCityResults(results);
      if (results.length === 0) setWeatherError("No matching cities found.");
    } catch (e: any) {
      setWeatherError(e?.message || "City search failed.");
      setCityResults([]);
    } finally {
      setSearchingCities(false);
    }
  };

  // Pick a city result → fetch weather by lat/lon
  const onPickCity = async (item: GeoResult) => {
    setCityResults([]);
    setFetchingWeather(true);
    setWeatherError(null);
    setWeatherInfo(null);

    try {
      const data = await fetchWeatherByLatLon({ lat: item.lat, lon: item.lon });
      const label = `${item.name}${item.state ? `, ${item.state}` : ""} — ${item.country}`;
      setCity(label);
      setWeatherInfo({
        condition: data.main,
        tempF: data.tempF,
        tempC: data.tempC,
      });
      setWeather(data.main);
    } catch (e: any) {
      setWeatherError(e?.message || "Weather unavailable for that city.");
    } finally {
      setFetchingWeather(false);
    }
  };

  // Button handler: blank city → GPS; typed city → try direct fetch (auto-geocode)
  const handleFetchWeather = async () => {
    setFetchingWeather(true);
    setWeatherError(null);
    setWeatherInfo(null);

    try {
      if (!city.trim()) {
        await fetchWeatherFromGPS();
      } else {
        const { main, tempF, tempC } = await fetchWeather({ city: city.trim() });
        setWeatherInfo({ condition: main, tempF, tempC });
        setWeather(main);
        setCityResults([]);
      }
    } catch (err: any) {
      setWeatherError(
        (err?.message || "Weather unavailable") +
        " — Try the search button to select your city from the list."
      );
    } finally {
      setFetchingWeather(false);
    }
  };

  // Constant for image sizing
  const IMAGE_SIZE = 90;

  // ------------ subcomponents ------------

  const BackButton = () => (
    <SecondaryButton
      title="← Back"
      onPress={() => navigation.goBack()}
      style={{ marginBottom: t.spacing(4), alignSelf: "flex-start" }}
    />
  );

  const OutfitImage: React.FC<{ uri?: string; score?: number; label?: string }> = ({
    uri,
    score,
    label,
  }) => {
    const [imgLoading, setImgLoading] = useState(true);
    const [imgError, setImgError] = useState(false);
    const pct = typeof score === "number" ? Math.round(score * 100) : undefined;

    // If uri is missing, force error box (avoids red screen / weird blank)
    useEffect(() => {
      if (!uri) {
        setImgError(true);
        setImgLoading(false);
      } else {
        setImgError(false);
        setImgLoading(true);
      }
    }, [uri]);

    return (
      <View
        style={{
          position: "relative",
          marginRight: t.spacing(2),
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        {imgLoading && !imgError && (
          <ActivityIndicator size="small" style={{ position: "absolute" }} />
        )}

        {imgError ? (
          <View
            style={{
              width: IMAGE_SIZE,
              height: IMAGE_SIZE,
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
            source={{ uri: uri! }}
            onLoadEnd={() => setImgLoading(false)}
            onError={() => {
              setImgError(true);
              setImgLoading(false);
            }}
            style={{
              width: IMAGE_SIZE,
              height: IMAGE_SIZE,
              borderRadius: t.radius.sm,
              backgroundColor: t.colors.background,
            }}
          />
        )}

        {typeof pct === "number" && !imgError && (
          <View
            style={{
              position: "absolute",
              top: 6,
              right: 6,
              backgroundColor: "rgba(0,0,0,0.55)", // Keeping precise overlay opacity
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 8,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>
              {pct}%
            </Text>
          </View>
        )}

        {!!label && (
          <View
            style={{
              position: "absolute",
              left: 6,
              right: 6,
              bottom: 6,
              backgroundColor: "rgba(0,0,0,0.4)", // Keeping precise overlay opacity
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 6,
            }}
          >
            <Text style={{ color: "#fff", fontSize: 11 }} numberOfLines={1}>
              {label}
            </Text>
          </View>
        )}
      </View>
    );
  };

  // ------------ early exits / gates (NO HOOKS BELOW THIS) ------------

  if (loadingProfile || firstLoad) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: t.colors.background,
          alignItems: "center",
          justifyContent: "center",
        }}
        edges={["top", "left", "right", "bottom"]}
      >
        <ActivityIndicator size="large" color={t.colors.primary} />
      </SafeAreaView>
    );
  }

  // ------------ render ------------

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.background }}
      edges={["top", "left", "right", "bottom"]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        enabled={Platform.OS === "ios"}
      >
        <FlatList
          data={mainData}
          keyExtractor={(outfit, index) => keyForOutfit(outfit, index)}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          contentContainerStyle={{
            flexGrow: 1,
            padding: t.spacing(6),
            paddingBottom: (t.spacing(10) ?? 0) + insets.bottom + t.spacing(4),
            backgroundColor: t.colors.background,
          }}
          ListHeaderComponent={
            <View>
              <BackButton />

              {!!route.params?.collectionName && <View style={{ padding: 16, marginVertical: 12, borderRadius: 16, backgroundColor: "#eaf3ff" }}>
                <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>Styling your {route.params.collectionName} collection</Text>
                <SecondaryButton title="Show entire wardrobe" onPress={() => navigation.setParams({ allowedItemIds: undefined, collectionName: undefined })} />
              </View>}
              <Text style={[t.textStyles.h2, { marginVertical: 12, color: t.colors.textPrimary }]}>Your style brief</Text>
              <TextInput accessibilityLabel="Describe the outfit you want" value={briefInput} onChangeText={setBriefInput}
                maxLength={500} multiline placeholder="A business outfit for a cold workday…"
                placeholderTextColor={t.colors.textSecondary} style={{ padding: 14, minHeight: 88, borderWidth: 1,
                  borderColor: t.colors.inputBorder, borderRadius: 14, backgroundColor: t.colors.white, color: t.colors.textPrimary }} />
              <SecondaryButton title="Apply style brief" onPress={() => {
                const parsed = parseStyleBrief(briefInput); setStyleBrief(parsed.brief);
                if (parsed.occasion) setOccasion(parsed.occasion);
                if (parsed.weather) { setWeather(parsed.weather); setWeatherInfo(null); setUseWeatherFilter(true); }
              }} style={{ marginVertical: 12 }} />
              {!!styleBrief && <Text style={[t.textStyles.small, { color: t.colors.textSecondary }]}>Using your brief: {styleBrief}</Text>}
              <View style={{ flexDirection: "row", alignItems: "center", marginVertical: 12 }}>
                <Switch value={preferUnderused} onValueChange={setPreferUnderused} trackColor={{ false: t.colors.muted, true: t.colors.primary }} />
                <Text style={[t.textStyles.body, { marginLeft: 8, color: t.colors.textPrimary }]}>Rediscover underused pieces</Text>
              </View>
              {/* Focus banner from Suggested Changes deep-link */}
              {focusedIds.length > 0 && (
                <View
                  style={{
                    padding: t.spacing(2),
                    borderRadius: t.radius.md,
                    borderWidth: 1,
                    borderColor: t.colors.muted,
                    backgroundColor: t.colors.white,
                    marginBottom: t.spacing(3),
                  }}
                >
                  <Text style={[t.textStyles.body, { color: t.colors.textPrimary, marginBottom: t.spacing(1) }]}>
                    Showing outfits that{" "}
                    <Text style={{ fontWeight: "700" }}>include your selected item(s)</Text>
                    {focusReason ? ` — focus: ${focusReason}` : ""}.
                  </Text>

                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      <Switch
                        value={filterFocusedOnly}
                        onValueChange={setFilterFocusedOnly}
                        trackColor={{ false: t.colors.muted, true: t.colors.primary }}
                        thumbColor={t.colors.white}
                      />
                      <Text
                        style={[
                          t.textStyles.small,
                          { color: t.colors.textPrimary, marginLeft: t.spacing(1) },
                        ]}
                      >
                        Only show outfits that include the focused item(s)
                      </Text>
                    </View>

                    <TouchableOpacity
                      onPress={() => {
                        setFocusedIds([]);
                        setFocusReason(undefined);
                        setFilterFocusedOnly(false);
                      }}
                    >
                      <Text style={[t.textStyles.button, { color: t.colors.accent }]}>Clear focus</Text>
                    </TouchableOpacity>
                  </View>

                  {!loadingSuggestions && filterFocusedOnly && processedSuggestions.length === 0 && (
                    <Text style={[t.textStyles.small, { color: t.colors.danger, marginTop: t.spacing(1) }]}>
                      No outfits include the selected item(s). Try turning off “Only show…” or tap “Clear focus”.
                    </Text>
                  )}
                </View>
              )}

              {/* Weather */}
              <Text style={[t.textStyles.h2, { marginTop: t.spacing(2), color: t.colors.textPrimary }]}>
                🌤️ Weather-based suggestions (optional)
              </Text>
              <Text style={[t.textStyles.small, { marginTop: t.spacing(1), color: t.colors.textSecondary }]}>
                Skip this section if you prefer outfits without weather rules. You can always turn weather off with the
                switch below and we&apos;ll still suggest full outfits.
              </Text>

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginTop: t.spacing(2),
                }}
              >
                <Text
                  style={[
                    t.textStyles.body,
                    { color: t.colors.textPrimary, flex: 1, marginRight: t.spacing(2) },
                  ]}
                >
                  Use weather to filter outfits
                </Text>
                <Switch
                  value={useWeatherFilter}
                  onValueChange={setUseWeatherFilter}
                  trackColor={{ false: t.colors.muted, true: t.colors.primary }}
                  thumbColor={t.colors.white}
                />
              </View>

              <View style={{ flexDirection: "row", gap: 8, alignItems: "center", marginTop: t.spacing(2) }}>
                <TextInput
                  value={city}
                  onChangeText={(v) => {
                    setCity(v);
                    if (!v.trim()) setCityResults([]);
                  }}
                  placeholder="Enter ANY city worldwide (or leave blank to use GPS)"
                  placeholderTextColor={t.colors.textSecondary}
                  style={{
                    flex: 1,
                    backgroundColor: t.colors.white,
                    borderRadius: t.radius.sm,
                    paddingHorizontal: t.spacing(3),
                    paddingVertical: t.spacing(2),
                    color: t.colors.textPrimary,
                    borderWidth: 1,
                    borderColor: t.colors.muted,
                  }}
                  autoCapitalize="words"
                  returnKeyType="search"
                  onSubmitEditing={handleFetchWeather}
                />

                <TouchableOpacity
                  onPress={onSearchCities}
                  accessibilityRole="button"
                  accessibilityLabel="Search cities"
                  style={{
                    paddingHorizontal: t.spacing(3),
                    paddingVertical: t.spacing(2),
                    backgroundColor: t.colors.white,
                    borderRadius: t.radius.sm,
                    borderWidth: 1,
                    borderColor: t.colors.muted,
                  }}
                >
                  {searchingCities ? (
                    <ActivityIndicator />
                  ) : (
                    <Ionicons name="search" size={18} color={t.colors.textPrimary} />
                  )}
                </TouchableOpacity>
              </View>

              {/* ✅ IMPORTANT: No nested vertical FlatList here (prevents scroll conflicts). */}
              {cityResults.length > 0 && (
                <View
                  style={{
                    marginTop: t.spacing(2),
                    backgroundColor: t.colors.white,
                    borderRadius: t.radius.sm,
                    borderWidth: 1,
                    borderColor: t.colors.muted,
                    overflow: "hidden",
                  }}
                >
                  {cityResults.map((item, i) => (
                    <View key={`${item.name}-${item.lat}-${item.lon}-${i}`}>
                      <TouchableOpacity
                        onPress={() => onPickCity(item)}
                        style={{ paddingVertical: 10, paddingHorizontal: 12 }}
                      >
                        <Text style={{ color: t.colors.textPrimary, fontSize: 16 }}>
                          {item.name}
                          {item.state ? `, ${item.state}` : ""} — {item.country}
                        </Text>
                        <Text style={{ color: t.colors.textSecondary, fontSize: 12 }}>
                          lat {item.lat.toFixed(3)}, lon {item.lon.toFixed(3)}
                        </Text>
                      </TouchableOpacity>
                      {i !== cityResults.length - 1 && (
                        <View style={{ height: 1, backgroundColor: t.colors.muted }} />
                      )}
                    </View>
                  ))}
                </View>
              )}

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

              {!useWeatherFilter && (
                <Text style={[t.textStyles.small, { marginTop: t.spacing(1), color: t.colors.textSecondary }]}>
                  Weather filter is off — we&apos;ll suggest outfits without removing jackets or layers based on your
                  location.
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

              <View style={{ zIndex: 1000, marginBottom: t.spacing(4) }}>
                <DropDownPicker<string>
                  open={occOpen}
                  value={occasion}
                  items={occItems}
                  setOpen={setOccOpen}
                  setValue={(val) => {
                    if (typeof val === "function") {
                      setOccasion((prev) => (val(prev) as OccValue) ?? "");
                    } else {
                      setOccasion((val as OccValue) ?? "");
                    }
                  }}
                  setItems={() => {
                    /* items are memoized and static */
                  }}
                  onChangeValue={(val) => setOccasion(((val as string) ?? "") as OccValue)}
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
                  TickIconComponent={() => (
                    <Ionicons name="checkmark" size={16} color={t.colors.primary} />
                  )}
                  CloseIconComponent={() => (
                    <Ionicons name="close" size={18} color={t.colors.textPrimary} />
                  )}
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

              {loadingSuggestions && (
                <ActivityIndicator size="large" style={{ marginTop: t.spacing(4) }} color={t.colors.primary} />
              )}

              {!loadingSuggestions && processedSuggestions.length === 0 && (
                <Text style={[t.textStyles.body, { color: t.colors.textPrimary, marginTop: t.spacing(2) }]}>
                  No outfits found yet. Add a top and bottom, or a dress and shoes. Try clearing focus or changing the occasion.
                </Text>
              )}

              {!isPro && !loadingSuggestions && processedSuggestions.length > 0 && (
                <Text style={[t.textStyles.h3, { marginVertical: t.spacing(4), color: t.colors.textPrimary }]}>
                  Free Preview: Example Suggestion
                </Text>
              )}
            </View>
          }
          renderItem={({ item: outfit }) => {
            if (loadingSuggestions || processedSuggestions.length === 0) return null;

            const explanation = generateOutfitExplanation(
              outfit.map((i) => ({
                category: i.category,
                color: i.color,
                score: i.score,
              })),
              profile?.skinTone || "",
              profile?.bodyType || "",
              occasion || undefined,
              useWeatherFilter ? weather : undefined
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
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>
                    Match Quality: {matchPct}%
                  </Text>

                  <TouchableOpacity onPress={() => setExplainOpen((v) => !v)}>
                    <Text style={[t.textStyles.button, { color: t.colors.accent }]}>
                      {explainOpen ? "Hide" : "Why this outfit?"}
                    </Text>
                  </TouchableOpacity>
                </View>

                {(explainOpen || !isPro) && (
                  <Text style={[t.textStyles.body, { marginVertical: t.spacing(2), color: t.colors.textPrimary }]}>
                    {explanation}
                  </Text>
                )}

                <FlatList
                  data={outfit}
                  horizontal
                  renderItem={({ item }) => (
                    <OutfitImage
                      uri={item.imageUrl}
                      score={item.score}
                      label={`${item.category} • ${item.color}`}
                    />
                  )}
                  keyExtractor={(item, idx) => `${item.id || "noid"}-${idx}`}
                  showsHorizontalScrollIndicator={false}
                />

                <View style={{ flexDirection: "row", marginTop: t.spacing(3), justifyContent: "space-between" }}>
                  <SecondaryButton title="👍 Like" onPress={() => submitFeedback(outfit, true)} />
                  <SecondaryButton title="👎 Dislike" onPress={() => submitFeedback(outfit, false)} />
                  <PrimaryButton title="💾 Save" onPress={() => saveOutfit(outfit)} />
                </View>
                <SecondaryButton title="Log this outfit in my wear diary" onPress={() => navigation.push("WearDiary", { itemIds: outfit.map((item) => item.id) })}
                  style={{ marginTop: t.spacing(2) }} />
              </View>
            );
          }}
          ListFooterComponent={
            !isPro && !loadingSuggestions && processedSuggestions.length > 0 ? (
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
