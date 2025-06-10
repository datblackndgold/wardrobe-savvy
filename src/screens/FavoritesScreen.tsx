import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { db, auth } from '../firebase';
import { collection, getDocs } from 'firebase/firestore';

type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
};

export default function FavoritesScreen() {
  const [favorites, setFavorites] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadFavorites = async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;

      try {
        const favRef = collection(db, 'users', uid, 'favorites');
        const favSnap = await getDocs(favRef);
        const items: WardrobeItem[] = favSnap.docs.map((docSnap) => docSnap.data() as WardrobeItem);
        setFavorites(items);
      } catch (error) {
        console.error('Failed to load favorites:', error);
      } finally {
        setLoading(false);
      }
    };

    loadFavorites();
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#000" />
      </View>
    );
  }

  if (favorites.length === 0) {
    return (
      <View style={styles.center}>
        <Text>No favorites yet.</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={favorites}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <View style={styles.item}>
          <Image source={{ uri: item.imageUrl }} style={styles.image} />
          <Text>{item.category}</Text>
          <Text>{item.color}</Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  item: { padding: 10, borderBottomWidth: 1, borderColor: '#ccc' },
  image: { width: '100%', height: 200, resizeMode: 'cover' },
});
