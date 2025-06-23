import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Image,
  Button,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { collection, getDocs, addDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { suggestOutfits, WardrobeItem, WardrobeItemWithConfidence } from '../utils/matching';
import { generateOutfitExplanation } from '../utils/explanation';

export default function OutfitSuggestionsScreen() {
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [outfits, setOutfits] = useState<WardrobeItemWithConfidence[][]>([]);
  const [loading, setLoading] = useState(false);

  const fetchWardrobe = async () => {
    try {
      setLoading(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');
      const snapshot = await getDocs(collection(db, 'users', uid, 'wardrobe'));
      const items: WardrobeItem[] = snapshot.docs.map((doc) => ({
        id: doc.id,
        category: doc.data().category,
        color: doc.data().color,
        imageUrl: doc.data().imageUrl,
      }));
      setWardrobe(items);
    } catch (e) {
      console.error('Fetch wardrobe failed', e);
    } finally {
      setLoading(false);
    }
  };

  const generateSuggestions = () => {
    const skinTone = 'Medium'; // use stored value if available
    const bodyType = 'Athletic'; // use stored value if available
    const occasion = 'Casual';
    const weather = 'Warm';

    const outfitSuggestions = suggestOutfits(
      wardrobe,
      skinTone,
      bodyType,
      occasion,
      weather
    );
    setOutfits(outfitSuggestions);
  };

  const saveFavorite = async (outfit: WardrobeItemWithConfidence[]) => {
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('No UID');
      await addDoc(collection(db, 'users', uid, 'favorites'), {
        items: outfit.map((item) => ({
          id: item.id,
          category: item.category,
          color: item.color,
          imageUrl: item.imageUrl,
          confidence: item.confidence,
        })),
        savedAt: Date.now(),
      });
      alert('Outfit saved!');
    } catch (e) {
      console.error('Save failed', e);
    }
  };

  useEffect(() => {
    fetchWardrobe();
  }, []);

  useEffect(() => {
    if (wardrobe.length > 0) {
      generateSuggestions();
    }
  }, [wardrobe]);

  if (loading) return <ActivityIndicator size="large" />;

  return (
    <ScrollView style={styles.container}>
      {outfits.length === 0 ? (
        <Text>No outfit suggestions found.</Text>
      ) : (
        outfits.map((outfit: WardrobeItemWithConfidence[], i: number) => (
          <View key={i} style={styles.outfitBlock}>
            {outfit.map((item: WardrobeItemWithConfidence, j: number) => (
              <View key={j} style={styles.item}>
                <Image source={{ uri: item.imageUrl }} style={styles.image} />
                <Text>{item.category} - {item.color}</Text>
                <Text>Confidence: {(item.confidence * 100).toFixed(1)}%</Text>
              </View>
            ))}
            <Text style={styles.explanation}>
              {generateOutfitExplanation(
                outfit,
                'Medium',
                'Athletic',
                'Casual',
                'Warm'
              )}
            </Text>
            <Button title="Save to Favorites" onPress={() => saveFavorite(outfit)} />
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16 },
  outfitBlock: {
    marginBottom: 20,
    padding: 10,
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
  },
  item: { marginBottom: 8 },
  image: { width: '100%', height: 200, resizeMode: 'cover', borderRadius: 6 },
  explanation: { marginTop: 8, fontStyle: 'italic' },
});
