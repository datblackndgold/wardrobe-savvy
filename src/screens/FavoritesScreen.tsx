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
import Purchases from 'react-native-purchases';
import { useNavigation, useRoute } from '@react-navigation/native';
// @ts-ignore
const Toast = require('react-native-toast-message').default;

// ---- SET YOUR SOFT CAP HERE ----
const FREE_LIMITS = {
  favorites: 3,        // Up to 3 favorited items (wardrobe)
  favoritesOutfits: 1, // Up to 1 favorited outfit
};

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
  const [isPro, setIsPro] = useState(false);

  const navigation = useNavigation();
  const route = useRoute();
  const uid = auth.currentUser?.uid;

  // Pro status checker
  const fetchProStatus = async () => {
    try {
      // @ts-ignore
      const customerInfo = await Purchases.getCustomerInfo();
      setIsPro(!!customerInfo.entitlements.active['Pro']);
    } catch {
      setIsPro(false);
    }
  };

  // Listen for callback from SubscriptionScreen (Pro upgrade)
  useEffect(() => {
    if (route.params && typeof route.params.onProUpgrade === "function") {
      fetchProStatus();
      navigation.setParams({ onProUpgrade: undefined });
    }
  }, [route.params]);

  // Check Pro status on mount
  useEffect(() => {
    fetchProStatus();
  }, []);

  useEffect(() => {
    if (!uid) return;
    loadFavorites();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, isPro]);

  const loadFavorites = async () => {
    try {
      setLoading(true);
      const wardrobeRef = collection(db, 'users', uid!, 'favorites');
      const wardrobeSnap = await getDocs(wardrobeRef);
      const wardrobeItems: WardrobeItem[] = wardrobeSnap.docs.map((docSnap: QueryDocumentSnapshot<DocumentData>) => ({
        ...(docSnap.data() as WardrobeItem),
        _docId: docSnap.id,
      }));
      wardrobeItems.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setWardrobeFavorites(wardrobeItems);

      const outfitsRef = collection(doc(db, 'users', uid!), 'favoritesOutfits');
      const outfitsSnap = await getDocs(outfitsRef);
      const outfits: Outfit[] = outfitsSnap.docs.map((docSnap: QueryDocumentSnapshot<DocumentData>) => ({
        ...(docSnap.data() as Outfit),
        _docId: docSnap.id,
      }));
      outfits.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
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

  // Soft cap logic: over limit?
  const overItemLimit = !isPro && wardrobeFavorites.length >= FREE_LIMITS.favorites;
  const overOutfitLimit = !isPro && outfitFavorites.length >= FREE_LIMITS.favoritesOutfits;

  // Show upgrade message if not Pro and no favorites yet
  if (!isPro && wardrobeFavorites.length === 0 && outfitFavorites.length === 0 && !loading) {
    return (
      <View style={styles.center}>
        {/* Back Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
        >
          <Ionicons name="arrow-back" size={28} color="#222" />
        </TouchableOpacity>

        <Ionicons name="star" size={60} color="#ffd700" style={{ marginBottom: 16 }} />
        <Text style={[styles.heading, { marginTop: 36 }]}>Unlock Favorites</Text>
        <Text style={{ textAlign: 'center', color: '#444', marginBottom: 24, fontSize: 16 }}>
          Save and view your favorite items and outfits by upgrading to Wardrobe Savvy Pro.
        </Text>
        <TouchableOpacity
          style={styles.upgradeButton}
          onPress={() => navigation.navigate('Subscription', {
            onProUpgrade: fetchProStatus
          })}
        >
          <Text style={styles.upgradeText}>Go Pro to Unlock Favorites</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* === Back Button === */}
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
        hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      >
        <Ionicons name="arrow-back" size={28} color="#222" />
      </TouchableOpacity>

      {/* Wardrobe Items */}
      {wardrobeFavorites.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.heading, { marginTop: 36 }]}>
            Favorite Items <Text style={styles.counter}>({wardrobeFavorites.length}/{isPro ? '∞' : FREE_LIMITS.favorites})</Text>
          </Text>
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
          {/* Gating message */}
          {overItemLimit && (
            <View style={styles.lockedBanner}>
              <Ionicons name="lock-closed" size={28} color="#3887fd" />
              <View style={{ marginLeft: 8 }}>
                <Text style={styles.lockedText}>
                  Free limit reached! Go Pro to save unlimited favorite items.
                </Text>
                <TouchableOpacity
                  style={styles.upgradeButtonSmall}
                  onPress={() => navigation.navigate('Subscription', {
                    onProUpgrade: fetchProStatus
                  })}
                >
                  <Text style={styles.upgradeTextSmall}>Unlock Pro</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {/* Outfits */}
      {outfitFavorites.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.heading, { marginTop: 36 }]}>
            Saved Outfits <Text style={styles.counter}>({outfitFavorites.length}/{isPro ? '∞' : FREE_LIMITS.favoritesOutfits})</Text>
          </Text>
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
          {/* Gating message */}
          {overOutfitLimit && (
            <View style={styles.lockedBanner}>
              <Ionicons name="lock-closed" size={28} color="#3887fd" />
              <View style={{ marginLeft: 8 }}>
                <Text style={styles.lockedText}>
                  Free limit reached! Go Pro to save unlimited favorite outfits.
                </Text>
                <TouchableOpacity
                  style={styles.upgradeButtonSmall}
                  onPress={() => navigation.navigate('Subscription', {
                    onProUpgrade: fetchProStatus
                  })}
                >
                  <Text style={styles.upgradeTextSmall}>Unlock Pro</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {/* Loader */}
      {loading && (
        <View style={{ marginTop: 32 }}>
          <ActivityIndicator size="large" color="#3887fd" />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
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
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  heading: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 10,
    color: '#222',
    // marginTop: 36, // Now set inline above for clarity
  },
  counter: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#3887fd',
    marginLeft: 5,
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
  lockedBanner: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e7f0ff',
    borderRadius: 8,
    padding: 12,
  },
  lockedText: {
    color: '#3887fd',
    fontWeight: 'bold',
    fontSize: 15,
    marginBottom: 6,
  },
  upgradeButton: {
    marginTop: 12,
    backgroundColor: '#3887fd',
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 8,
  },
  upgradeText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  upgradeButtonSmall: {
    backgroundColor: '#3887fd',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  upgradeTextSmall: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
});
