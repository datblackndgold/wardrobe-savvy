// src/screens/OutfitSuggestionsScreen.tsx

import React, { useState, useEffect } from 'react';
import { View, Text, Button, FlatList, ActivityIndicator, StyleSheet } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  collection,
  getDocs,
  addDoc,
  doc,
  getDoc,
} from 'firebase/firestore';
import { WardrobeItem, WardrobeItemWithScore, suggestOutfits } from '../utils/matching';
import { generateOutfitExplanation, OutfitItem } from '../utils/explanation';
import GamificationBanner from '../components/GamificationBanner';  // ← imported banner

export default function OutfitSuggestionsScreen() {
  const auth = getAuth();
  const db = getFirestore();
  const userId = auth.currentUser?.uid;

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [suggestions, setSuggestions] = useState<WardrobeItemWithScore[][]>([]);
  const [occasion, setOccasion] = useState<string>();
  const [weather, setWeather] = useState<string>();
  const [skinTone, setSkinTone] = useState<string>('');
  const [bodyType, setBodyType] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  // Load profile and wardrobe items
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

  // Regenerate suggestions whenever inputs change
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
        console.error('Error generating suggestions:', err);
      } finally {
        setLoading(false);
      }
    })();
  }, [wardrobe, skinTone, bodyType, occasion, weather, userId]);

  // Save an outfit to Firestore favorites
  const saveOutfit = async (outfit: WardrobeItemWithScore[]) => {
    if (!userId) return;
    const favRef = collection(db, 'users', userId, 'favorites', 'outfits');
    try {
      await addDoc(favRef, {
        items: outfit.map(item => ({
          id: item.id,
          category: item.category,
          color: item.color,
          imageUrl: item.imageUrl,
          score: item.score,
        })),
        createdAt: new Date(),
      });
    } catch (err) {
      console.error('Error saving outfit:', err);
    }
  };

  return (
    <View style={styles.container}>
      <GamificationBanner />  {/* ← added banner here */}

      {/* Filters */}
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
        <Picker
          selectedValue={weather}
          style={styles.picker}
          onValueChange={val => setWeather(val)}
        >
          <Picker.Item label="Any Weather" value={undefined} />
          <Picker.Item label="Warm" value="Warm" />
          <Picker.Item label="Cold" value="Cold" />
          <Picker.Item label="Rainy" value="Rainy" />
          <Picker.Item label="Hot" value="Hot" />
          <Picker.Item label="Cool" value="Cool" />
        </Picker>
      </View>

      {/* Suggestions */}
      {loading ? (
        <ActivityIndicator size="large" style={styles.loader} />
      ) : (
        <FlatList
          data={suggestions}
          keyExtractor={(outfit, idx) =>
            outfit.map(i => i.id).join('-') + '-' + idx
          }
          renderItem={({ item: outfit }) => {
            const explanationItems: OutfitItem[] = outfit.map(i => ({
              category: i.category,
              color: i.color,
              score: i.score,
            }));

            const explanation = generateOutfitExplanation(
              explanationItems,
              skinTone,
              bodyType,
              occasion,
              weather
            );

            return (
              <View style={styles.outfitCard}>
                <Text style={styles.explanationText}>{explanation}</Text>
                <Button
                  title="Save to Favorites"
                  onPress={() => saveOutfit(outfit)}
                />
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  pickerRow: { flexDirection: 'row', marginBottom: 12 },
  picker: { flex: 1, height: 50 },
  loader: { marginTop: 40 },
  outfitCard: {
    marginBottom: 20,
    padding: 16,
    borderRadius: 8,
    backgroundColor: '#fafafa',
    elevation: 2,
  },
  explanationText: { marginBottom: 12, lineHeight: 20 },
});
