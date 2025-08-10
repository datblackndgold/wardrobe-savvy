import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Button,
  FlatList,
  ActivityIndicator,
  StyleSheet,
  TextInput,
  Image,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '../utils/storage.ts';
import { auth, db } from '../firebase.ts';
import {
  collection,
  getDocs,
  getDoc,
  doc,
  addDoc,
} from 'firebase/firestore';
import Purchases from 'react-native-purchases';
import { useNavigation, useRoute } from '@react-navigation/native';
import { WardrobeItem, WardrobeItemWithScore, suggestOutfits } from '../utils/matching.ts';
import { generateOutfitExplanation } from '../utils/explanation.ts';
import { fetchWeather } from '../utils/weather.ts';
import { FREE_LIMITS } from '../utils/proLimits.ts';
const Toast = require('react-native-toast-message').default;

// Responsive detection
const screenWidth = Dimensions.get('window').width;
const isTablet = screenWidth >= 768;

// AsyncStorage keys for first-run explanation
const EXPLAIN_LAUNCH_COUNT_KEY = 'ws_explain_launch_count';

export default function OutfitSuggestionsScreen() {
  const userId = auth.currentUser?.uid || undefined;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [suggestions, setSuggestions] = useState<WardrobeItemWithScore[][]>([]);
  const [occasion, setOccasion] = useState<string | undefined>();
  const [weather, setWeather] = useState<string | undefined>();
  const [skinTone, setSkinTone] = useState<string>('');
  const [bodyType, setBodyType] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [isPro, setIsPro] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  const [city, setCity] = useState('Atlanta');
  const [fetchingWeather, setFetchingWeather] = useState(false);
  const [weatherInfo, setWeatherInfo] = useState<{ condition: string; tempF: number; tempC: number } | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [outfitHistory, setOutfitHistory] = useState<any[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);

  // “Why this outfit?” auto-open logic
  const [explainOpen, setExplainOpen] = useState<boolean>(false);

  // ---------- Helpers ----------
  const averageScore = (outfit: WardrobeItemWithScore[]) =>
    Math.round((outfit.reduce((s, i) => s + (i.score ?? 0), 0) / Math.max(1, outfit.length)) * 100);

  const ensureExplainOpenForFirstRuns = async () => {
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
      // fail-open is fine: just show it once
      setExplainOpen(true);
    }
  };

  // ---------- Pro status & saved outfits ----------
  const fetchProAndSavedCount = async () => {
    try {
      // @ts-ignore
      const customerInfo = await Purchases.getCustomerInfo();
      setIsPro(!!customerInfo.entitlements.active['Pro']); // Capital P!
    } catch {
      setIsPro(false);
    }
    if (userId) {
      const favRef = collection(doc(db, 'users', userId), 'favoritesOutfits');
      const snap = await getDocs(favRef);
      setSavedCount(snap.size);
    }
  };

  // ---------- Feedback history (with occasion) ----------
  const fetchFeedbackHistory = async () => {
    if (!userId) {
      setOutfitHistory([]);
      return;
    }
    const feedbackSnap = await getDocs(collection(doc(db, 'users', userId), 'outfitFeedback'));
    const history = feedbackSnap.docs.map(d => ({
      outfitIds: (d.data().items || []).map((i: any) => i.id),
      date: d.data().createdAt?.toDate?.() ? d.data().createdAt.toDate().toISOString() : new Date().toISOString(),
      liked: d.data().liked,
      occasion: d.data().occasion,
    }));
    setOutfitHistory(history);
  };

  // Listen for callback from SubscriptionScreen (Pro upgrade)
  useEffect(() => {
    if (route.params && typeof route.params.onProUpgrade === 'function') {
      fetchProAndSavedCount();
      navigation.setParams({ onProUpgrade: undefined });
    }
  }, [route.params]);

  // Check Pro status and saved outfit count on mount
  useEffect(() => {
    fetchProAndSavedCount();
  }, [userId]);

  // Fetch feedback history on mount and when occasion changes
  useEffect(() => {
    fetchFeedbackHistory();
  }, [userId, occasion]);

  // Load profile + wardrobe
  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const profileSnap = await getDoc(doc(db, 'users', userId));
        if (profileSnap.exists()) {
          const data = profileSnap.data();
          setSkinTone(data.skinTone || '');
          setBodyType(data.bodyType || '');
        }
        const wardSnap = await getDocs(collection(db, 'users', userId, 'wardrobeItems'));
        setWardrobe(wardSnap.docs.map(d => d.data() as WardrobeItem));
      } catch (err) {
        Toast.show({ type: 'error', text1: 'Error loading wardrobe', text2: String(err) });
      }
    })();
  }, [userId]);

  // Ensure explanation behavior for first runs
  useEffect(() => {
    ensureExplainOpenForFirstRuns();
  }, []);

  // Generate suggestions with history
  useEffect(() => {
    if (!userId || !skinTone || !bodyType || wardrobe.length === 0) {
      setLoading(false);
      return;
    }
    setLoading(true);
    (async () => {
      try {
        const results = await suggestOutfits(
          wardrobe,
          skinTone,
          bodyType,
          occasion,
          weather,
          outfitHistory
        );
        setSuggestions(results);
      } catch (err) {
        Toast.show({ type: 'error', text1: 'Error generating suggestions', text2: String(err) });
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wardrobe, skinTone, bodyType, occasion, weather, userId, outfitHistory, refreshTick]);

  // ---------- Actions ----------
  const saveOutfit = async (outfit: WardrobeItemWithScore[]) => {
    if (!userId) return;

    // Soft cap logic for free users
    if (!isPro && savedCount >= FREE_LIMITS.savedOutfits) {
      Toast.show({
        type: 'info',
        text1: `You can save up to ${FREE_LIMITS.savedOutfits} outfit${FREE_LIMITS.savedOutfits > 1 ? 's' : ''} for free.`,
        text2: 'Upgrade to Pro for unlimited saved outfits.',
      });
      return;
    }

    const validItems = outfit.filter(item =>
      item.id && item.category && item.color && item.imageUrl && typeof item.score === 'number'
    );

    if (validItems.length === 0) {
      Toast.show({ type: 'error', text1: 'Cannot save outfit', text2: 'Missing fields.' });
      return;
    }

    try {
      const favRef = collection(doc(db, 'users', userId), 'favoritesOutfits');
      await addDoc(favRef, { items: validItems, createdAt: new Date() });
      setSavedCount(count => count + 1);
      Toast.show({ type: 'success', text1: 'Outfit saved to favorites!' });
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Error saving outfit', text2: String(err) });
    }
  };

  // Save feedback (with occasion)
  const submitFeedback = async (outfit: WardrobeItemWithScore[], liked: boolean) => {
    if (!userId) return;

    const validItems = outfit
      .filter(item => item.id && item.category && item.color)
      .map(item => ({
        id: item.id,
        category: item.category,
        color: item.color,
      }));

    if (validItems.length === 0) {
      Toast.show({ type: 'error', text1: 'Cannot submit feedback', text2: 'Missing fields.' });
      return;
    }

    try {
      const feedbackRef = collection(doc(db, 'users', userId), 'outfitFeedback');
      await addDoc(feedbackRef, {
        items: validItems,
        liked,
        occasion: occasion ?? null,
        createdAt: new Date(),
      });
      await fetchFeedbackHistory();
      Toast.show({
        type: 'success',
        text1: 'Thanks for your feedback!',
        text2: liked ? 'You liked this outfit.' : 'You disliked this outfit.',
      });
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Error submitting feedback', text2: String(err) });
    }
  };

  const handleFetchWeather = async () => {
    if (!city) return;
    setFetchingWeather(true);
    setWeatherError(null);
    setWeatherInfo(null);
    try {
      const { main, tempF, tempC } = await fetchWeather(city);
      setWeatherInfo({ condition: main, tempF, tempC });
      setWeather(main);
    } catch (err: any) {
      setWeatherError(err.message || 'Weather unavailable');
    } finally {
      setFetchingWeather(false);
    }
  };

  // ---------- UI Bits ----------
  const BackButton = () => (
    <TouchableOpacity
      style={[styles.backButton, isTablet && styles.backButtonTablet]}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      <Ionicons name="arrow-back" size={isTablet ? 38 : 28} color="#222" />
    </TouchableOpacity>
  );

  // Safe image with loader + fallback
  const OutfitImage: React.FC<{ uri: string }> = ({ uri }) => {
    const [imgLoading, setImgLoading] = useState(true);
    const [imgError, setImgError] = useState(false);

    return (
      <View style={[styles.imageWrap, isTablet && styles.imageWrapTablet]}>
        {imgLoading && !imgError && <ActivityIndicator size="small" style={styles.imageLoader} />}
        {imgError ? (
          <View style={[styles.imageFallback, isTablet && styles.outfitImageTablet]}>
            <Ionicons name="image" size={isTablet ? 42 : 28} color="#aaa" />
          </View>
        ) : (
          <Image
            source={{ uri }}
            onLoadEnd={() => setImgLoading(false)}
            onError={() => {
              setImgError(true);
              setImgLoading(false);
            }}
            style={[styles.outfitImage, isTablet && styles.outfitImageTablet]}
          />
        )}
      </View>
    );
  };

  // ---------- Early exits ----------
  if (!skinTone || !bodyType) {
    return (
      <View style={[styles.container, isTablet && styles.containerTablet]}>
        <BackButton />
        <Text style={[styles.errorText, { marginTop: isTablet ? 60 : 36 }, isTablet && styles.errorTextTablet]}>
          Please complete your profile (skin tone and body type) to get outfit suggestions.
        </Text>
      </View>
    );
  }

  // ---------- Pro Gating ----------
  if (!isPro) {
    return (
      <View style={[styles.container, isTablet && styles.containerTablet]}>
        <BackButton />
        <Text style={[styles.sectionTitle, { marginTop: isTablet ? 60 : 36 }, isTablet && styles.sectionTitleTablet]}>
          AI Outfit Suggestions
        </Text>

        {loading ? (
          <ActivityIndicator size="large" style={styles.loader} />
        ) : suggestions.length === 0 ? (
          <Text style={[styles.infoText, isTablet && styles.infoTextTablet]}>
            No suggestions available. Try adding at least a top, bottom, and accessory.
          </Text>
        ) : (
          <>
            <Text style={[{ color: '#444', fontWeight: 'bold', fontSize: isTablet ? 19 : 15, marginBottom: 8 }]}>
              Free Preview: Example Suggestion
            </Text>
            <FlatList
              data={suggestions.slice(0, 1)}
              keyExtractor={(_, index) => `outfit-${index}`}
              renderItem={({ item: outfit }) => {
                const explanationItems = outfit.map(i => ({
                  category: i.category,
                  color: i.color,
                  score: i.score,
                }));
                const explanation = generateOutfitExplanation(
                  explanationItems, skinTone, bodyType, occasion, weather
                );
                const matchPct = averageScore(outfit);

                return (
                  <View style={[styles.outfitCard, isTablet && styles.outfitCardTablet]}>
                    <Text style={[styles.matchQuality, isTablet && styles.matchQualityTablet]}>
                      Match Quality: {matchPct}%
                    </Text>
                    <Text style={[styles.explanationText, isTablet && styles.explanationTextTablet]}>{explanation}</Text>
                    <FlatList
                      data={outfit}
                      horizontal
                      keyExtractor={(item, idx) => `${item.id}-${idx}`}
                      renderItem={({ item }) => <OutfitImage uri={item.imageUrl} />}
                      ListEmptyComponent={<Text>No items</Text>}
                      showsHorizontalScrollIndicator={false}
                    />
                  </View>
                );
              }}
            />
            <View style={{ alignItems: 'center', marginTop: isTablet ? 36 : 24 }}>
              <Text style={{ color: '#3887fd', fontWeight: 'bold', fontSize: isTablet ? 20 : 16 }}>
                Saved outfits: {savedCount} / {FREE_LIMITS.savedOutfits}
              </Text>
              <Ionicons name="lock-closed" size={isTablet ? 68 : 48} color="#3887fd" style={{ marginBottom: 12 }} />
              <Text style={{ color: '#3887fd', fontWeight: 'bold', fontSize: isTablet ? 22 : 16, marginBottom: 4 }}>
                Unlock Full AI Suggestions
              </Text>
              <Text style={{ color: '#666', textAlign: 'center', marginBottom: isTablet ? 24 : 18, fontSize: isTablet ? 16 : 14 }}>
                Go Pro to see unlimited, personalized AI outfit recommendations and save unlimited looks!
              </Text>
              <TouchableOpacity
                style={[styles.upgradeButton, isTablet && styles.upgradeButtonTablet]}
                onPress={() =>
                  navigation.navigate('Subscription', {
                    onProUpgrade: fetchProAndSavedCount,
                  })
                }
              >
                <Text style={[styles.upgradeText, isTablet && styles.upgradeTextTablet]}>Go Pro</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    );
  }

  // ---------- Full Pro Experience ----------
  return (
    <View style={[styles.container, isTablet && styles.containerTablet]}>
      <BackButton />

      {/* Weather section */}
      <View style={[styles.section, { marginTop: isTablet ? 60 : 36 }]}>
        <Text style={[styles.sectionTitle, isTablet && styles.sectionTitleTablet]}>🌤️ Weather-based suggestions (optional)</Text>
        <Text style={[styles.infoText, isTablet && styles.infoTextTablet]}>
          Enter a city (e.g. <Text style={styles.italic}>Atlanta</Text>) and tap Get Weather.
        </Text>
        <View style={[styles.weatherRow, isTablet && styles.weatherRowTablet]}>
          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="e.g. Atlanta"
            style={[styles.cityInput, isTablet && styles.cityInputTablet]}
          />
          <Button title="Get Weather" onPress={handleFetchWeather} disabled={fetchingWeather} />
        </View>
        {fetchingWeather && <ActivityIndicator size="small" style={{ marginTop: 4 }} />}
        {weatherInfo && (
          <Text style={[styles.weatherSummary, isTablet && styles.weatherSummaryTablet]}>
            {weatherInfo.condition} – {Math.round(weatherInfo.tempF)}°F / {Math.round(weatherInfo.tempC)}°C
          </Text>
        )}
        {weatherError && <Text style={[styles.errorText, isTablet && styles.errorTextTablet]}>{weatherError}</Text>}
      </View>

      {/* Occasion */}
      <View style={styles.pickerRow}>
        <Picker
          selectedValue={occasion}
          style={[styles.picker, isTablet && styles.pickerTablet]}
          onValueChange={val => setOccasion(val)}
        >
          <Picker.Item label="Any Occasion" value={undefined} />
          <Picker.Item label="Casual" value="Casual" />
          <Picker.Item label="Formal" value="Formal" />
          <Picker.Item label="Business" value="Business" />
          <Picker.Item label="Athletic" value="Athletic" />
          <Picker.Item label="Party" value="Party" />
        </Picker>
      </View>

      <Button
        title="Refresh Outfit Suggestions"
        onPress={() => {
          setLoading(true);
          setSuggestions([]);
          fetchFeedbackHistory();
          setRefreshTick(t => t + 1); // force re-run
        }}
        disabled={loading}
        color="#3887fd"
      />

      {loading ? (
        <ActivityIndicator size="large" style={styles.loader} />
      ) : suggestions.length === 0 ? (
        <Text style={[styles.infoText, isTablet && styles.infoTextTablet]}>
          No suggestions available. Try adding at least a top, bottom, and accessory.
        </Text>
      ) : (
        <FlatList
          data={suggestions}
          keyExtractor={(_, index) => `outfit-${index}`}
          renderItem={({ item: outfit }) => {
            const explanationItems = outfit.map(i => ({
              category: i.category,
              color: i.color,
              score: i.score,
            }));
            const explanation = generateOutfitExplanation(
              explanationItems, skinTone, bodyType, occasion, weather
            );
            const matchPct = averageScore(outfit);

            return (
              <View style={[styles.outfitCard, isTablet && styles.outfitCardTablet]}>
                {/* Match Quality */}
                <View style={styles.rowBetween}>
                  <Text style={[styles.matchQuality, isTablet && styles.matchQualityTablet]}>
                    Match Quality: {matchPct}%
                  </Text>
                  <TouchableOpacity onPress={() => setExplainOpen(v => !v)} style={styles.whyButton}>
                    <Ionicons name={explainOpen ? 'chevron-up' : 'chevron-down'} size={isTablet ? 22 : 18} color="#3887fd" />
                    <Text style={[styles.whyText, isTablet && styles.whyTextTablet]}>
                      Why this outfit?
                    </Text>
                  </TouchableOpacity>
                </View>

                {explainOpen && (
                  <Text style={[styles.explanationText, isTablet && styles.explanationTextTablet]}>
                    {explanation}
                  </Text>
                )}

                <FlatList
                  data={outfit}
                  horizontal
                  keyExtractor={(item, idx) => `${item.id}-${idx}`}
                  renderItem={({ item }) => <OutfitImage uri={item.imageUrl} />}
                  ListEmptyComponent={<Text>No items</Text>}
                  showsHorizontalScrollIndicator={false}
                />

                <View style={styles.buttonRow}>
                  <TouchableOpacity onPress={() => submitFeedback(outfit, true)} style={styles.feedbackButton}>
                    <Ionicons name="thumbs-up" size={isTablet ? 28 : 20} color="#4CAF50" />
                    <Text style={[styles.feedbackText, isTablet && styles.feedbackTextTablet]}>Like</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => submitFeedback(outfit, false)} style={styles.feedbackButton}>
                    <Ionicons name="thumbs-down" size={isTablet ? 28 : 20} color="#E53935" />
                    <Text style={[styles.feedbackText, isTablet && styles.feedbackTextTablet]}>Dislike</Text>
                  </TouchableOpacity>
                  <Button title="Save" onPress={() => saveOutfit(outfit)} color="#3887fd" />
                </View>
              </View>
            );
          }}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9f9f9', padding: 16 },
  containerTablet: { padding: 44, paddingTop: 60 },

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
  backButtonTablet: { top: 30, left: 28, padding: 12 },

  section: { marginBottom: 16 },
  sectionTitle: { fontWeight: 'bold', fontSize: 16, marginBottom: 4 },
  sectionTitleTablet: { fontSize: 22, marginBottom: 12 },
  infoText: { fontSize: 14, color: '#666' },
  infoTextTablet: { fontSize: 19 },
  italic: { fontStyle: 'italic' },

  weatherRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 },
  weatherRowTablet: { marginTop: 18 },
  weatherSummary: { marginTop: 8, fontSize: 14, color: '#3887fd' },
  weatherSummaryTablet: { fontSize: 18, marginTop: 16 },

  pickerRow: { marginBottom: 16 },
  picker: { backgroundColor: '#fff', borderRadius: 6, height: 50 },
  pickerTablet: { height: 60 },

  loader: { marginTop: 40 },

  cityInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  cityInputTablet: {
    fontSize: 20,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },

  outfitCard: {
    marginBottom: 24,
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  outfitCardTablet: {
    marginBottom: 40,
    padding: 32,
    borderRadius: 22,
  },

  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },

  matchQuality: { fontWeight: 'bold', color: '#222', fontSize: 15 },
  matchQualityTablet: { fontSize: 20 },

  whyButton: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 8 },
  whyText: { color: '#3887fd', marginLeft: 4, fontWeight: '600' },
  whyTextTablet: { fontSize: 18 },

  explanationText: {
    marginBottom: 12,
    fontSize: 14,
    color: '#333',
    lineHeight: 20,
  },
  explanationTextTablet: {
    fontSize: 18,
    marginBottom: 18,
    lineHeight: 28,
  },

  imageWrap: { marginRight: 8, justifyContent: 'center', alignItems: 'center' },
  imageWrapTablet: { marginRight: 18 },
  imageLoader: { position: 'absolute', zIndex: 1 },
  imageFallback: {
    width: 90,
    height: 90,
    borderRadius: 8,
    backgroundColor: '#eee',
    justifyContent: 'center',
    alignItems: 'center',
  },

  outfitImage: {
    width: 90,
    height: 90,
    borderRadius: 8,
    backgroundColor: '#eee',
  },
  outfitImageTablet: {
    width: 140,
    height: 140,
    borderRadius: 14,
  },

  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    justifyContent: 'space-between',
  },
  feedbackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#f2f2f2',
    borderRadius: 6,
  },
  feedbackText: {
    marginLeft: 4,
    fontSize: 14,
    color: '#444',
  },
  feedbackTextTablet: {
    fontSize: 18,
    marginLeft: 10,
  },

  errorText: {
    color: '#e53935',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 20,
  },
  errorTextTablet: {
    fontSize: 22,
    marginTop: 36,
  },

  upgradeButton: {
    marginTop: 10,
    backgroundColor: '#3887fd',
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 8,
  },
  upgradeButtonTablet: {
    paddingHorizontal: 50,
    paddingVertical: 22,
    borderRadius: 14,
    marginTop: 24,
  },
  upgradeText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  upgradeTextTablet: {
    fontSize: 22,
    letterSpacing: 0.5,
  },
});
