import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Button,
  FlatList,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { auth, db } from '../firebase.ts';
import {
  collection,
  getDocs,
} from 'firebase/firestore';
import { WardrobeItem, WardrobeItemWithScore, suggestOutfits } from '../utils/matching.ts';
import { saveWardrobeCache, loadWardrobeCache } from '../utils/localCache.ts';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

export default function OfflineOutfitPlannerScreen() {
  const uid = auth.currentUser?.uid;

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [suggestions, setSuggestions] = useState<WardrobeItemWithScore[][]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isConnected, setIsConnected] = useState<boolean>(true);

  const navigation = useNavigation();

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      setIsConnected(!!state.isConnected);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      let items: WardrobeItem[] = [];

      if (isConnected && uid) {
        const snap = await getDocs(collection(db, 'users', uid, 'wardrobeItems'));
        items = snap.docs.map(d => d.data() as WardrobeItem);
        await saveWardrobeCache(items);
      } else {
        items = await loadWardrobeCache();
      }

      setWardrobe(items);
      setLoading(false);
    }
    loadData();
  }, [isConnected, uid]);

  useEffect(() => {
    async function compute() {
      if (wardrobe.length === 0) {
        setSuggestions([]);
        return;
      }
      setLoading(true);
      const skinTone = 'Medium';
      const bodyType = 'Mesomorph (Muscular)';
      const results = await suggestOutfits(wardrobe, skinTone, bodyType);
      setSuggestions(results);
      setLoading(false);
    }
    compute();
  }, [wardrobe]);

  if (loading) {
    return (
      <View style={styles.loader}>
        {/* Back Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
        >
          <Ionicons name="arrow-back" size={28} color="#222" />
        </TouchableOpacity>
        <ActivityIndicator size="large" color="#3887fd" />
        <Text style={styles.loadingText}>Loading wardrobe and generating outfits...</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Back Button */}
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
        hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      >
        <Ionicons name="arrow-back" size={28} color="#222" />
      </TouchableOpacity>

      <Text style={[styles.status, { marginTop: 36 }]}>
        {isConnected ? '🟢 You are online' : '🔴 Offline mode: using cached data'}
      </Text>

      {suggestions.length === 0 ? (
        <Text style={styles.note}>No wardrobe items available for suggestions.</Text>
      ) : (
        <FlatList
          data={suggestions}
          keyExtractor={(_, i) => `outfit-${i}`}
          renderItem={({ item: outfit, index }) => (
            <View style={styles.outfitCard}>
              <Text style={styles.outfitHeader}>Outfit {index + 1}</Text>
              {outfit.map(i => (
                <Text key={i.id} style={styles.outfitItem}>
                  • {i.category} — {i.color} ({(i.score * 100).toFixed(0)}%)
                </Text>
              ))}
            </View>
          )}
          scrollEnabled={false}
        />
      )}

      <View style={styles.refreshContainer}>
        <Button title="Refresh Data" onPress={() => {}} color="#3887fd" />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    backgroundColor: '#fff',
    flexGrow: 1,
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
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#555',
    textAlign: 'center',
  },
  status: {
    textAlign: 'center',
    marginBottom: 16,
    fontWeight: '600',
    color: '#333',
  },
  note: {
    textAlign: 'center',
    fontStyle: 'italic',
    color: '#888',
    marginBottom: 24,
  },
  outfitCard: {
    padding: 14,
    marginBottom: 14,
    backgroundColor: '#f0f4fc',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d0dff7',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  outfitHeader: {
    fontWeight: 'bold',
    fontSize: 16,
    marginBottom: 8,
    color: '#333',
  },
  outfitItem: {
    fontSize: 14,
    color: '#444',
    marginBottom: 4,
  },
  refreshContainer: {
    marginTop: 20,
    alignItems: 'center',
  },
});
