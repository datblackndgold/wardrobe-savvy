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
import { auth, db } from '../firebase';
import { collection, getDocs, deleteDoc, doc } from 'firebase/firestore';

// Shape of each saved‐outfit document
type SavedOutfit = {
  id: string;
  items: {
    id: string;
    category: string;
    color: string;
    imageUrl: string;
    confidence?: number;  // if you used "confidence"
    score?: number;       // if you used "score"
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
              await deleteDoc(
                doc(db, 'users', uid, 'savedOutfits', outfitId)
              );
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
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (savedOutfits.length === 0) {
    return (
      <View style={styles.center}>
        <Text>You haven’t saved any outfits yet.</Text>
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
            <Icon name="trash" size={20} color="red" />
          </TouchableOpacity>

          <Text style={styles.savedAt}>
            Saved: {new Date(outfit.savedAt).toLocaleString()}
          </Text>

          {outfit.items.map((item, i) => (
            <View key={i} style={styles.itemRow}>
              <Image source={{ uri: item.imageUrl }} style={styles.image} />
              <View style={styles.info}>
                <Text>{item.category}</Text>
                <Text>{item.color}</Text>
                {item.confidence != null && (
                  <Text>
                    Confidence: {(item.confidence * 100).toFixed(1)}%
                  </Text>
                )}
                {item.score != null && (
                  <Text>Score: {(item.score * 100).toFixed(1)}%</Text>
                )}
              </View>
            </View>
          ))}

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
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  outfitBlock: {
    marginBottom: 24,
    padding: 12,
    backgroundColor: '#fff',
    borderRadius: 8,
    borderColor: '#ddd',
    borderWidth: 1,
    position: 'relative',
  },
  deleteBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 10,
  },
  savedAt: {
    fontSize: 12,
    color: '#555',
    marginBottom: 8,
  },
  itemRow: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  image: {
    width: 80,
    height: 80,
    borderRadius: 6,
    marginRight: 10,
  },
  info: {
    justifyContent: 'center',
  },
  avg: {
    marginTop: 8,
    fontStyle: 'italic',
  },
});
