import React, { useState, useEffect } from 'react';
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
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { Ionicons } from '@expo/vector-icons';
import { auth, db } from '../firebase.ts';
import {
  collection,
  getDocs,
  getDoc,
  doc,
  addDoc,
} from 'firebase/firestore';
import { WardrobeItem, WardrobeItemWithScore, suggestOutfits } from '../utils/matching.ts';
import { generateOutfitExplanation, OutfitItem } from '../utils/explanation.ts';
import { fetchWeather } from '../utils/weather.ts';
const Toast = require('react-native-toast-message').default;

export default function OutfitSuggestionsScreen() {
  const userId = auth.currentUser?.uid;

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [suggestions, setSuggestions] = useState<WardrobeItemWithScore[][]>([]);
  const [occasion, setOccasion] = useState<string>();
  const [weather, setWeather] = useState<string | undefined>();
  const [skinTone, setSkinTone] = useState<string>('');
  const [bodyType, setBodyType] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  const [city, setCity] = useState('Atlanta');
  const [fetchingWeather, setFetchingWeather] = useState(false);
  const [weatherInfo, setWeatherInfo] = useState<{ condition: string, tempF: number, tempC: number } | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    (async () => {
      const profileSnap = await getDoc(doc(db, 'users', userId));
      if (profileSnap.exists()) {
        const data = profileSnap.data();
        setSkinTone(data.skinTone || '');
        setBodyType(data.bodyType || '');
      }
      const wardSnap = await getDocs(collection(db, 'users', userId, 'wardrobeItems'));
      setWardrobe(wardSnap.docs.map(d => d.data() as WardrobeItem));
    })();
  }, [userId]);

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
          weather
        );
        setSuggestions(results);
      } catch (err) {
        Toast.show({ type: 'error', text1: 'Error generating suggestions', text2: String(err) });
      } finally {
        setLoading(false);
      }
    })();
  }, [wardrobe, skinTone, bodyType, occasion, weather, userId]);

  const saveOutfit = async (outfit: WardrobeItemWithScore[]) => {
    if (!userId) return;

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
      Toast.show({ type: 'success', text1: 'Outfit saved to favorites!' });
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Error saving outfit', text2: String(err) });
    }
  };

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
        createdAt: new Date(),
      });
      Toast.show({
        type: 'success',
        text1: `Thanks for your feedback!`,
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

  if (!skinTone || !bodyType) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>
          Please complete your profile (skin tone and body type) to get outfit suggestions.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🌤️ Weather-based suggestions (optional)</Text>
        <Text style={styles.infoText}>
          Enter a city (e.g. <Text style={styles.italic}>Atlanta</Text>) and tap Get Weather.
        </Text>
        <View style={styles.weatherRow}>
          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="e.g. Atlanta"
            style={styles.cityInput}
          />
          <Button title="Get Weather" onPress={handleFetchWeather} disabled={fetchingWeather} />
        </View>
        {fetchingWeather && <ActivityIndicator size="small" style={{ marginTop: 4 }} />}
        {weatherInfo && (
          <Text style={styles.weatherSummary}>
            {weatherInfo.condition} – {Math.round(weatherInfo.tempF)}°F / {Math.round(weatherInfo.tempC)}°C
          </Text>
        )}
        {weatherError && <Text style={styles.errorText}>{weatherError}</Text>}
      </View>

      <View style={styles.pickerRow}>
        <Picker
          selectedValue={occasion}
          style={styles.picker}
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
        }}
        disabled={loading}
        color="#3887fd"
      />

      {loading ? (
        <ActivityIndicator size="large" style={styles.loader} />
      ) : suggestions.length === 0 ? (
        <Text style={styles.infoText}>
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

            return (
              <View style={styles.outfitCard}>
                <Text style={styles.explanationText}>{explanation}</Text>
                <FlatList
                  data={outfit}
                  horizontal
                  keyExtractor={(item, idx) => `${item.id}-${idx}`}
                  renderItem={({ item }) => (
                    <Image
                      source={{ uri: item.imageUrl }}
                      style={styles.outfitImage}
                    />
                  )}
                  ListEmptyComponent={<Text>No items</Text>}
                />
                <View style={styles.buttonRow}>
                  <TouchableOpacity onPress={() => submitFeedback(outfit, true)} style={styles.feedbackButton}>
                    <Ionicons name="thumbs-up" size={20} color="#4CAF50" />
                    <Text style={styles.feedbackText}>Like</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => submitFeedback(outfit, false)} style={styles.feedbackButton}>
                    <Ionicons name="thumbs-down" size={20} color="#E53935" />
                    <Text style={styles.feedbackText}>Dislike</Text>
                  </TouchableOpacity>
                  <Button title="Save" onPress={() => saveOutfit(outfit)} color="#3887fd" />
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9f9f9', padding: 16 },
  section: { marginBottom: 16 },
  sectionTitle: { fontWeight: 'bold', fontSize: 16, marginBottom: 4 },
  infoText: { fontSize: 14, color: '#666' },
  italic: { fontStyle: 'italic' },
  weatherRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 },
  weatherSummary: { marginTop: 8, fontSize: 14, color: '#3887fd' },
  pickerRow: { marginBottom: 16 },
  picker: { backgroundColor: '#fff', borderRadius: 6, height: 50 },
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
  explanationText: {
    marginBottom: 12,
    fontSize: 14,
    color: '#333',
    lineHeight: 20,
  },
  outfitImage: {
    width: 90,
    height: 90,
    borderRadius: 8,
    backgroundColor: '#eee',
    marginRight: 8,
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
  errorText: {
    color: '#e53935',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 20,
  },
});
