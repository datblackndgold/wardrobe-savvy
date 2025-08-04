import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Alert,
} from 'react-native';
import Icon from 'react-native-vector-icons/FontAwesome';
import { auth, db } from '../firebase.ts';
import { collection, getDocs, deleteDoc, doc } from 'firebase/firestore';
import Purchases from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { FREE_LIMITS } from '../utils/proLimits.ts';

type SavedOutfit = {
  id: string;
  items: {
    id: string;
    category: string;
    color: string;
    imageUrl: string;
    confidence?: number;
    score?: number;
  }[];
  savedAt: string;
  averageConfidence?: number;
};

export default function SavedOutfitsScreen() {
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPro, setIsPro] = useState(false);
  const navigation = useNavigation();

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

  // Fetch saved outfits
  const fetchSavedOutfits = async () => {
    setLoading(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Not logged in');
      const snap = await getDocs(collection(db, 'users', uid, 'savedOutfits'));
      const data = snap.docs.map(d => ({
        id: d.id,
        ...(d.data() as Omit<SavedOutfit, 'id'>),
      }));
      setSavedOutfits(data);
    } catch (err) {
      console.error('Error loading saved outfits', err);
      Alert.alert('Error', 'Could not load your saved outfits.');
    } finally {
      setLoading(false);
    }
  };

  // Pro and data refresh on focus
  useFocusEffect(
    useCallback(() => {
      fetchProStatus();
      fetchSavedOutfits();
    }, [])
  );

  // Delete outfit handler
  const deleteOutfit = (outfitId: string) => {
    Alert.alert(
      'Delete Outfit',
      'Are you sure you want to remove this saved outfit?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const uid = auth.currentUser!.uid;
              await deleteDoc(doc(db, 'users', uid, 'savedOutfits', outfitId));
              fetchSavedOutfits();
            } catch (err) {
              console.error('Delete failed', err);
              Alert.alert('Error', 'Could not delete outfit.');
            }
          },
        },
      ]
    );
  };

  // Soft cap logic
  const atFreeLimit = !isPro && savedOutfits.length >= FREE_LIMITS.savedOutfits;

  // Back Button component
  const BackButton = () => (
    <TouchableOpacity
      style={styles.backButton}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      <Ionicons name="arrow-back" size={28} color="#222" />
    </TouchableOpacity>
  );

  // Show lock screen for non-Pro users with zero outfits
  if (!isPro && savedOutfits.length === 0 && !loading) {
    return (
      <View style={styles.center}>
        <BackButton />
        <Ionicons name="lock-closed" size={60} color="#3887fd" style={{ marginBottom: 16, marginTop: 36 }} />
        <Text style={styles.heading}>Unlock Saved Outfits</Text>
        <Text style={{ textAlign: 'center', color: '#444', marginBottom: 24, fontSize: 16 }}>
          Save and revisit your favorite outfits by upgrading to Wardrobe Savvy Pro.
        </Text>
        <TouchableOpacity
          style={styles.upgradeButton}
          onPress={() => navigation.navigate('Subscription')}
        >
          <Text style={styles.upgradeText}>Go Pro to Save Outfits</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <BackButton />
      {/* Soft cap/limit banner */}
      {!isPro && (
        <View style={[styles.limitBanner, atFreeLimit && styles.limitBannerWarn, { marginTop: 36 }]}>
          <Ionicons
            name={atFreeLimit ? 'alert-circle' : 'information-circle'}
            size={18}
            color={atFreeLimit ? '#E53935' : '#3887fd'}
            style={{ marginRight: 8 }}
          />
          <Text style={[styles.limitBannerText, atFreeLimit && { color: '#E53935' }]}>
            {atFreeLimit
              ? `Free limit: ${FREE_LIMITS.savedOutfits} saved outfits reached. Upgrade for unlimited!`
              : `Free users can save up to ${FREE_LIMITS.savedOutfits} outfits. Upgrade for unlimited!`
            }
          </Text>
          <TouchableOpacity
            style={styles.upgradeButtonMini}
            onPress={() => navigation.navigate('Subscription')}
          >
            <Text style={styles.upgradeTextMini}>Go Pro</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Loader */}
      {loading && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#3887fd" />
        </View>
      )}

      {/* Main content */}
      {(!loading && savedOutfits.length === 0) ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>You haven’t saved any outfits yet.</Text>
        </View>
      ) : (
        savedOutfits
          .slice(0, isPro ? savedOutfits.length : FREE_LIMITS.savedOutfits)
          .map(outfit => (
            <View key={outfit.id} style={styles.outfitBlock}>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => deleteOutfit(outfit.id)}
              >
                <Icon name="trash" size={18} color="#d32f2f" />
              </TouchableOpacity>
              <Text style={styles.savedAt}>
                Saved: {new Date(outfit.savedAt).toLocaleString()}
              </Text>
              <View style={styles.itemGrid}>
                {outfit.items.map((item, i) => (
                  <View key={i} style={styles.itemCard}>
                    <Image source={{ uri: item.imageUrl }} style={styles.image} />
                    <View style={styles.info}>
                      <Text style={styles.label}>{item.category}</Text>
                      <Text style={styles.subLabel}>{item.color}</Text>
                      {item.confidence != null && (
                        <Text style={styles.meta}>
                          Confidence: {(item.confidence * 100).toFixed(1)}%
                        </Text>
                      )}
                      {item.score != null && (
                        <Text style={styles.meta}>
                          Score: {(item.score * 100).toFixed(1)}%
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
              {outfit.averageConfidence != null && (
                <Text style={styles.avg}>
                  Avg. Confidence:{' '}
                  {(outfit.averageConfidence * 100).toFixed(1)}%
                </Text>
              )}
            </View>
          ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40,
    backgroundColor: '#f9f9f9',
  },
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
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyText: {
    fontSize: 16,
    color: '#666',
  },
  heading: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 10,
    color: '#222',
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
  upgradeButtonMini: {
    marginLeft: 12,
    backgroundColor: '#3887fd',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  upgradeTextMini: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
    textAlign: 'center',
  },
  outfitBlock: {
    marginBottom: 24,
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderColor: '#ddd',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
    position: 'relative',
  },
  deleteBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    padding: 8,
    zIndex: 10,
  },
  savedAt: {
    fontSize: 12,
    color: '#888',
    marginBottom: 10,
    textAlign: 'right',
  },
  itemGrid: {
    flexDirection: 'column',
    gap: 12,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    backgroundColor: '#f4f4f4',
    borderRadius: 8,
    padding: 8,
  },
  image: {
    width: 80,
    height: 80,
    borderRadius: 8,
    marginRight: 12,
    backgroundColor: '#eee',
  },
  info: {
    flex: 1,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
  subLabel: {
    fontSize: 14,
    color: '#555',
    marginTop: 2,
  },
  meta: {
    fontSize: 12,
    color: '#999',
  },
  avg: {
    marginTop: 12,
    textAlign: 'right',
    fontStyle: 'italic',
    color: '#3887fd',
  },
  // Soft cap banner
  limitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e6f0fb',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    marginHorizontal: 2,
  },
  limitBannerWarn: {
    backgroundColor: '#fff1f0',
    borderColor: '#E53935',
    borderWidth: 1,
  },
  limitBannerText: {
    flex: 1,
    color: '#3887fd',
    fontSize: 14,
    marginLeft: 4,
  },
});
