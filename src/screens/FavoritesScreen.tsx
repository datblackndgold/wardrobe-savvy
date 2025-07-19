import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { db, auth } from '../firebase.ts';
import {
  collection,
  doc,
  getDocs,
  deleteDoc,
  DocumentData,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import { formatDistanceToNow } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
// ✅ Toast import fix for Expo/TypeScript modules
// @ts-ignore
const Toast = require('react-native-toast-message').default;

type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  createdAt?: any;
  _docId?: string;
};

type Outfit = {
  items: WardrobeItem[];
  createdAt?: any;
  _docId?: string;
};

export default function FavoritesScreen() {
  const [wardrobeFavorites, setWardrobeFavorites] = useState<WardrobeItem[]>([]);
  const [outfitFavorites, setOutfitFavorites] = useState<Outfit[]>([]);
  const [loading, setLoading] = useState(true);

  const uid = auth.currentUser?.uid;

  useEffect(() => {
    if (!uid) return;
    loadFavorites();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const loadFavorites = async () => {
    try {
      const wardrobeRef = collection(db, 'users', uid!, 'favorites');
      const wardrobeSnap = await getDocs(wardrobeRef);
      const wardrobeItems: WardrobeItem[] = wardrobeSnap.docs.map((docSnap: QueryDocumentSnapshot<DocumentData>) => ({
        ...(docSnap.data() as WardrobeItem),
        _docId: docSnap.id,
      }));
      wardrobeItems.sort((a, b) =>
        (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
      );
      setWardrobeFavorites(wardrobeItems);

      const outfitsRef = collection(doc(db, 'users', uid!), 'favoritesOutfits');
      const outfitsSnap = await getDocs(outfitsRef);
      const outfits: Outfit[] = outfitsSnap.docs.map((docSnap: QueryDocumentSnapshot<DocumentData>) => ({
        ...(docSnap.data() as Outfit),
        _docId: docSnap.id,
      }));
      outfits.sort((a, b) =>
        (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
      );
      setOutfitFavorites(outfits);
    } catch (err) {
      console.error('Failed to load favorites:', err);
    } finally {
      setLoading(false);
    }
  };

  const confirmDelete = (type: 'item' | 'outfit', docId: string) => {
    Alert.alert(
      `Remove from Favorites`,
      `Are you sure you want to remove this ${type}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            if (type === 'item') removeWardrobeItem(docId);
            else removeOutfit(docId);
          },
        },
      ]
    );
  };

  const showToast = (message: string) => {
    Toast.show({
      type: 'success',
      text1: message,
      position: 'bottom',
      visibilityTime: 2000,
    });
  };

  const removeWardrobeItem = async (docId: string) => {
    try {
      await deleteDoc(doc(db, 'users', uid!, 'favorites', docId));
      setWardrobeFavorites(favs => favs.filter(item => item._docId !== docId));
      showToast('Item removed from favorites');
    } catch (err) {
      Alert.alert('Failed to remove favorite item', String(err));
    }
  };

  const removeOutfit = async (docId: string) => {
    try {
      await deleteDoc(doc(db, 'users', uid!, 'favoritesOutfits', docId));
      setOutfitFavorites(favs => favs.filter(item => item._docId !== docId));
      showToast('Outfit removed from favorites');
    } catch (err) {
      Alert.alert('Failed to remove favorite outfit', String(err));
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (wardrobeFavorites.length === 0 && outfitFavorites.length === 0) {
    return (
      <View style={styles.center}>
        <Text>No favorites saved yet.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Wardrobe Favorites */}
      {wardrobeFavorites.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.heading}>Favorite Items</Text>
          <FlatList
            data={wardrobeFavorites}
            keyExtractor={item => item._docId!}
            horizontal
            showsHorizontalScrollIndicator={false}
            renderItem={({ item }) => (
              <View style={styles.itemCard}>
                <Image source={{ uri: item.imageUrl }} style={styles.image} />
                <View style={styles.itemInfo}>
                  <Text style={styles.label}>{item.category}</Text>
                  <Text style={styles.label}>{item.color}</Text>
                  {item.createdAt && (
                    <Text style={styles.date}>
                      Saved {formatDistanceToNow(new Date(item.createdAt.seconds * 1000))} ago
                    </Text>
                  )}
                </View>
                <TouchableOpacity
                  style={styles.removeIcon}
                  onPress={() => confirmDelete('item', item._docId!)}
                >
                  <Ionicons name="trash" size={18} color="#cc0000" />
                </TouchableOpacity>
              </View>
            )}
          />
        </View>
      )}

      {/* Saved Outfits */}
      {outfitFavorites.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.heading}>Saved Outfits</Text>
          {outfitFavorites.map((outfit, idx) => (
            <View key={outfit._docId || idx} style={styles.outfitGroup}>
              <View style={styles.outfitHeader}>
                {outfit.createdAt && (
                  <Text style={styles.date}>
                    Saved {formatDistanceToNow(new Date(outfit.createdAt.seconds * 1000))} ago
                  </Text>
                )}
                <TouchableOpacity onPress={() => confirmDelete('outfit', outfit._docId!)}>
                  <Ionicons name="trash" size={20} color="#cc0000" />
                </TouchableOpacity>
              </View>
              <FlatList
                data={outfit.items}
                keyExtractor={item => item.id}
                horizontal
                showsHorizontalScrollIndicator={false}
                renderItem={({ item }) => (
                  <View style={styles.itemCard}>
                    <Image source={{ uri: item.imageUrl }} style={styles.image} />
                    <View style={styles.itemInfo}>
                      <Text style={styles.label}>{item.category}</Text>
                      <Text style={styles.label}>{item.color}</Text>
                    </View>
                  </View>
                )}
              />
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  heading: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 10,
    color: '#222',
  },
  section: {
    marginBottom: 32,
  },
  itemCard: {
    width: 120,
    marginRight: 14,
    borderRadius: 10,
    backgroundColor: '#fefefe',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 3,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: 120,
    backgroundColor: '#ddd',
  },
  label: {
    fontSize: 13,
    color: '#333',
  },
  itemInfo: {
    padding: 8,
  },
  outfitGroup: {
    marginBottom: 24,
  },
  outfitHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  date: {
    fontSize: 12,
    color: '#666',
  },
  removeIcon: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 4,
    elevation: 4,
  },
});
