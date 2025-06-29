// src/screens/OfflineOutfitPlannerScreen.tsx

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Button,
  FlatList,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { getAuth } from 'firebase/auth';
import { getFirestore, collection, getDocs } from 'firebase/firestore';
import { WardrobeItem, WardrobeItemWithScore, suggestOutfits } from '../utils/matching';
import { saveWardrobeCache, loadWardrobeCache } from '../utils/localCache';

export default function OfflineOutfitPlannerScreen() {
  const auth = getAuth();
  const db = getFirestore();
  const uid = auth.currentUser?.uid;

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [suggestions, setSuggestions] = useState<WardrobeItemWithScore[][]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isConnected, setIsConnected] = useState<boolean>(true);

  // Watch network status
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      setIsConnected(!!state.isConnected);
    });
    return () => unsubscribe();
  }, []);

  // Load data: online → Firestore & cache; offline → from cache
  useEffect(() => {
    async function loadData() {
      setLoading(true);
      let items: WardrobeItem[] = [];

      if (isConnected && uid) {
        // fetch fresh
        const snap = await getDocs(collection(db, 'users', uid, 'wardrobeItems'));
        items = snap.docs.map(d => d.data() as WardrobeItem);
        // update local cache
        await saveWardrobeCache(items);
      } else {
        // offline fallback
        items = await loadWardrobeCache();
      }

      setWardrobe(items);
      setLoading(false);
    }
    loadData();
  }, [isConnected, uid]);

  // Compute suggestions once wardrobe is loaded
  useEffect(() => {
    async function compute() {
      if (wardrobe.length === 0) {
        setSuggestions([]);
        return;
      }
      setLoading(true);
      // for demo, use defaults; in a real app you'd pull these from profile or UI
      const skinTone = 'Medium';
      const bodyType = 'Mesomorph (Muscular)';
      const results = await suggestOutfits(wardrobe, skinTone, bodyType);
      setSuggestions(results);
      setLoading(false);
    }
    compute();
  }, [wardrobe]);

  if (loading) {
    return <ActivityIndicator style={styles.loader} size="large" />;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.status}>
        {isConnected ? '🟢 Online mode' : '🔴 Offline mode'}
      </Text>

      {suggestions.length === 0 ? (
        <Text style={styles.note}>No items to suggest from.</Text>
      ) : (
        <FlatList
          data={suggestions}
          keyExtractor={(_, i) => `outfit-${i}`}
          renderItem={({ item: outfit, index }) => (
            <View style={styles.outfitCard}>
              <Text style={styles.outfitHeader}>Outfit {index + 1}</Text>
              {outfit.map(i => (
                <Text key={i.id}>
                  • {i.category} — {i.color} ({(i.score * 100).toFixed(0)}%)
                </Text>
              ))}
            </View>
          )}
        />
      )}

      <Button title="Refresh Data" onPress={() => {/* triggers useEffect via isConnected or uid */}} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  status: { textAlign: 'center', marginBottom: 12, fontWeight: '600' },
  note: { textAlign: 'center', fontStyle: 'italic' },
  outfitCard: {
    padding: 12,
    marginBottom: 12,
    backgroundColor: '#fafafa',
    borderRadius: 6,
    elevation: 1,
  },
  outfitHeader: { fontWeight: '600', marginBottom: 6 },
});
