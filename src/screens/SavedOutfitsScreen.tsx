import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    fetchSavedOutfits();
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#3887fd" />
      </View>
    );
  }

  if (savedOutfits.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>You haven’t saved any outfits yet.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {savedOutfits.map(outfit => (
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
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40,
    backgroundColor: '#f9f9f9',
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
});
