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
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';
import { theme } from '../theme.ts';

/**
 * ===== Navigation Types =====
 * If you already have RootStackParamList declared in ../navigation/types.ts, you can
 * remove this local declaration and import it instead. Otherwise this local type will
 * satisfy TypeScript for this screen.
 */
type RootStackParamList = {
  // This screen can receive an optional callback param that tells it a Pro upgrade happened
  Favorites: { onProUpgrade?: () => void } | undefined;

  // Your Subscription screen expects an optional onProUpgrade callback (Promise<void> OK too)
  Subscription: { onProUpgrade?: () => Promise<void> | void } | undefined;

  // Add other screens you navigate to if needed:
  // Home?: undefined;
  // Wardrobe?: undefined;
};

type FavoritesNav = NativeStackNavigationProp<RootStackParamList, 'Favorites'>;
type FavoritesRoute = RouteProp<RootStackParamList, 'Favorites'>;

const FREE_LIMITS = {
  favorites: 3,
  favoritesOutfits: 1,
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

  const navigation = useNavigation<FavoritesNav>();
  const route = useRoute<FavoritesRoute>();
  const uid = auth.currentUser?.uid;

  const fetchProStatus = async () => {
    try {
      // @ts-ignore - RevenueCat type definitions might be outdated in your setup
      const customerInfo = await Purchases.getCustomerInfo();
      setIsPro(!!customerInfo.entitlements.active['Pro']);
    } catch {
      setIsPro(false);
    }
  };

  // If this screen was opened with { onProUpgrade } and it triggers, refresh Pro state once.
  useEffect(() => {
    if (route.params?.onProUpgrade && typeof route.params.onProUpgrade === 'function') {
      // Run it then clear param so we don't re-run on every render
      Promise.resolve(route.params.onProUpgrade()).finally(() => {
        navigation.setParams({ onProUpgrade: undefined });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.onProUpgrade]);

  // Also query Pro status on mount
  useEffect(() => {
    fetchProStatus();
  }, []);

  useEffect(() => {
    if (!uid) return;
    loadFavorites();
  }, [uid, isPro]);

  const loadFavorites = async () => {
    try {
      setLoading(true);
      const wardrobeRef = collection(db, 'users', uid!, 'favorites');
      const wardrobeSnap = await getDocs(wardrobeRef);
      const wardrobeItems: WardrobeItem[] = wardrobeSnap.docs.map(
        (docSnap: QueryDocumentSnapshot<DocumentData>) => ({
          ...(docSnap.data() as WardrobeItem),
          _docId: docSnap.id,
        })
      );
      wardrobeItems.sort(
        (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
      );
      setWardrobeFavorites(wardrobeItems);

      const outfitsRef = collection(doc(db, 'users', uid!), 'favoritesOutfits');
      const outfitsSnap = await getDocs(outfitsRef);
      const outfits: Outfit[] = outfitsSnap.docs.map(
        (docSnap: QueryDocumentSnapshot<DocumentData>) => ({
          ...(docSnap.data() as Outfit),
          _docId: docSnap.id,
        })
      );
      outfits.sort(
        (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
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
    // @ts-ignore - Toast typings incomplete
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
      setWardrobeFavorites((favs) => favs.filter((item) => item._docId !== docId));
      showToast('Item removed from favorites');
    } catch (err) {
      Alert.alert('Failed to remove favorite item', String(err));
    }
  };

  const removeOutfit = async (docId: string) => {
    try {
      await deleteDoc(doc(db, 'users', uid!, 'favoritesOutfits', docId));
      setOutfitFavorites((favs) => favs.filter((item) => item._docId !== docId));
      showToast('Outfit removed from favorites');
    } catch (err) {
      Alert.alert('Failed to remove favorite outfit', String(err));
    }
  };

  const overItemLimit = !isPro && wardrobeFavorites.length >= FREE_LIMITS.favorites;
  const overOutfitLimit =
    !isPro && outfitFavorites.length >= FREE_LIMITS.favoritesOutfits;

  if (!isPro && wardrobeFavorites.length === 0 && outfitFavorites.length === 0 && !loading) {
    return (
      <View style={styles.center}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={28} color={theme.black} />
        </TouchableOpacity>
        <Ionicons name="star" size={60} color={theme.accent} style={{ marginBottom: 16 }} />
        <Text style={[styles.heading, { marginTop: 36 }]}>Unlock Favorites</Text>
        <Text style={styles.infoText}>
          Save and view your favorite items and outfits by upgrading to Wardrobe Savvy Pro.
        </Text>
        <TouchableOpacity
          style={styles.upgradeButton}
          onPress={() =>
            navigation.navigate('Subscription', { onProUpgrade: fetchProStatus })
          }
        >
          <Text style={styles.upgradeText}>Go Pro to Unlock Favorites</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
        <Ionicons name="arrow-back" size={28} color={theme.black} />
      </TouchableOpacity>

      {/* Wardrobe Items */}
      {wardrobeFavorites.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.heading}>
            Favorite Items{' '}
            <Text style={styles.counter}>
              ({wardrobeFavorites.length}/{isPro ? '∞' : FREE_LIMITS.favorites})
            </Text>
          </Text>
          <FlatList
            data={wardrobeFavorites}
            keyExtractor={(item) => item._docId!}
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
          {overItemLimit && (
            <View style={styles.lockedBanner}>
              <Ionicons name="lock-closed" size={28} color={theme.primary} />
              <View style={{ marginLeft: 8 }}>
                <Text style={styles.lockedText}>
                  Free limit reached! Go Pro to save unlimited favorite items.
                </Text>
                <TouchableOpacity
                  style={styles.upgradeButtonSmall}
                  onPress={() =>
                    navigation.navigate('Subscription', { onProUpgrade: fetchProStatus })
                  }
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
          <Text style={styles.heading}>
            Saved Outfits{' '}
            <Text style={styles.counter}>
              ({outfitFavorites.length}/{isPro ? '∞' : FREE_LIMITS.favoritesOutfits})
            </Text>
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
                keyExtractor={(item) => item.id}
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
          {overOutfitLimit && (
            <View style={styles.lockedBanner}>
              <Ionicons name="lock-closed" size={28} color={theme.primary} />
              <View style={{ marginLeft: 8 }}>
                <Text style={styles.lockedText}>
                  Free limit reached! Go Pro to save unlimited favorite outfits.
                </Text>
                <TouchableOpacity
                  style={styles.upgradeButtonSmall}
                  onPress={() =>
                    navigation.navigate('Subscription', { onProUpgrade: fetchProStatus })
                  }
                >
                  <Text style={styles.upgradeTextSmall}>Unlock Pro</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {loading && (
        <View style={{ marginTop: 32 }}>
          <ActivityIndicator size="large" color={theme.primary} />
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
    backgroundColor: theme.white,
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  heading: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 10,
    color: theme.black,
  },
  infoText: {
    textAlign: 'center',
    color: theme.black,
    marginBottom: 24,
    fontSize: 16,
  },
  counter: {
    fontSize: 15,
    fontWeight: 'bold',
    color: theme.primary,
    marginLeft: 5,
  },
  section: { marginBottom: 32 },
  itemCard: {
    width: 120,
    marginRight: 14,
    borderRadius: 10,
    backgroundColor: theme.white,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 3,
    position: 'relative',
  },
  image: { width: '100%', height: 120, backgroundColor: theme.muted },
  label: { fontSize: 13, color: theme.black },
  itemInfo: { padding: 8 },
  outfitGroup: { marginBottom: 24 },
  outfitHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  date: { fontSize: 12, color: theme.muted },
  removeIcon: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: theme.white,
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
    color: theme.primary,
    fontWeight: 'bold',
    fontSize: 15,
    marginBottom: 6,
  },
  upgradeButton: {
    marginTop: 12,
    backgroundColor: theme.primary,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 8,
  },
  upgradeText: {
    color: theme.white,
    fontWeight: 'bold',
    fontSize: 16,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  upgradeButtonSmall: {
    backgroundColor: theme.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  upgradeTextSmall: { color: theme.white, fontWeight: 'bold', fontSize: 14 },
});
