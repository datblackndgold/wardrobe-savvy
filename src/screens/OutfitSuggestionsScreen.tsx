import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { suggestOutfits, WardrobeItem } from '../utils/matching';

export default function OutfitSuggestionsScreen() {
  const [outfits, setOutfits] = useState<WardrobeItem[][]>([]);
  const [loading, setLoading] = useState(true);
  const [skinTone, setSkinTone] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [occasion, setOccasion] = useState('Casual');
  const [weather, setWeather] = useState('Warm');

  const occasionOptions = ['Casual', 'Formal', 'Business', 'Athletic', 'Party'];
  const weatherOptions = ['Warm', 'Cold', 'Rainy', 'Hot', 'Cool'];

  useEffect(() => {
    const fetchData = async () => {
      try {
        const uid = auth.currentUser?.uid;
        if (!uid) return;

        // Fetch user profile
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const data = userSnap.data();
          setSkinTone(data.skinTone || '');
          setBodyType(data.bodyType || '');
        }

        // Fetch wardrobe items
        const clothesSnapshot = await getDocs(collection(db, 'clothes'));
        const wardrobe: WardrobeItem[] = [];

        clothesSnapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.uid === uid) {
            wardrobe.push({
              id: docSnap.id,
              imageUrl: data.imageUrl,
              category: data.category,
              color: data.color,
            });
          }
        });

        const matchedOutfits = suggestOutfits(wardrobe, skinTone, bodyType, occasion, weather);
        setOutfits(matchedOutfits);
      } catch (err) {
        console.error('Failed to load outfit suggestions:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [skinTone, bodyType, occasion, weather]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#000" />
      </View>
    );
  }

  if (outfits.length === 0) {
    return (
      <View style={styles.center}>
        <Text>No outfit suggestions found. Try adding more items.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Suggested Outfits</Text>

      <Text style={styles.label}>Occasion</Text>
      <Picker
        selectedValue={occasion}
        onValueChange={(value) => setOccasion(value)}
        style={styles.picker}
      >
        {occasionOptions.map((opt) => (
          <Picker.Item key={opt} label={opt} value={opt} />
        ))}
      </Picker>

      <Text style={styles.label}>Weather</Text>
      <Picker
        selectedValue={weather}
        onValueChange={(value) => setWeather(value)}
        style={styles.picker}
      >
        {weatherOptions.map((opt) => (
          <Picker.Item key={opt} label={opt} value={opt} />
        ))}
      </Picker>

      <FlatList
        data={outfits}
        keyExtractor={(item, index) => `outfit-${index}`}
        renderItem={({ item }) => (
          <View style={styles.outfitBlock}>
            {item.map((piece, idx) => (
              <View key={idx} style={styles.item}>
                <Image source={{ uri: piece.imageUrl }} style={styles.image} />
                <Text>{piece.category}</Text>
                <Text>{piece.color}</Text>
              </View>
            ))}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 24, textAlign: 'center', marginBottom: 16 },
  label: { fontWeight: 'bold', marginTop: 12 },
  picker: { backgroundColor: '#eee', marginVertical: 6 },
  outfitBlock: {
    marginVertical: 12,
    borderWidth: 1,
    borderColor: '#ccc',
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#f9f9f9',
  },
  item: {
    marginBottom: 10,
  },
  image: {
    width: '100%',
    height: 200,
    resizeMode: 'cover',
    marginBottom: 4,
    borderRadius: 6,
  },
});
