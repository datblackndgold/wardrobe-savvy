import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Button,
  Dimensions,
} from 'react-native';
import { collection, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { auth, db } from '../firebase.ts';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, WardrobeItem } from '../navigation/types.ts';

const screenWidth = Dimensions.get('window').width;
const itemWidth = (screenWidth - 48) / 2; // 16 padding + 16 gap

export default function WardrobeScreen() {
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [imgLoadingMap, setImgLoadingMap] = useState<{ [key: string]: boolean }>({});

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const fetchWardrobe = async () => {
    try {
      setLoading(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');

      const snapshot = await getDocs(collection(db, 'users', uid, 'wardrobeItems'));
      const items: WardrobeItem[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          category: data.category,
          color: data.color,
          imageUrl: data.imageUrl,
        };
      });

      setWardrobe(items);
      setSelectedIds([]);
    } catch (e) {
      const msg = (e instanceof Error && e.message) ? e.message : String(e);
      Alert.alert('Error fetching wardrobe', msg);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchWardrobe();
    }, [])
  );

  const handleSelect = (id: string) => {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
    );
  };

  const handleDeleteSelected = async () => {
    Alert.alert(
      'Delete Items',
      `Are you sure you want to delete ${selectedIds.length} item(s)?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const uid = auth.currentUser?.uid;
              if (!uid) throw new Error('User not logged in');
              await Promise.all(
                selectedIds.map((id) =>
                  deleteDoc(doc(db, 'users', uid, 'wardrobeItems', id))
                )
              );
              Alert.alert('Deleted', 'Selected items have been deleted.');
              fetchWardrobe();
            } catch (e) {
              const msg = (e instanceof Error && e.message) ? e.message : String(e);
              Alert.alert('Error', msg);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: WardrobeItem }) => {
    const selected = selectedIds.includes(item.id);

    return (
      <TouchableOpacity
        style={[styles.card, selected && styles.selectedCard]}
        onPress={() => navigation.navigate('EditItem', { item })}
        onLongPress={() => handleSelect(item.id)}
        delayLongPress={200}
      >
        <View style={styles.imageWrapper}>
          <Image
            source={item.imageUrl ? { uri: item.imageUrl } : require('../../assets/placeholder.png')}
            style={styles.image}
            onLoadStart={() =>
              setImgLoadingMap((map) => ({ ...map, [item.id]: true }))
            }
            onLoadEnd={() =>
              setImgLoadingMap((map) => ({ ...map, [item.id]: false }))
            }
          />
          {imgLoadingMap[item.id] && (
            <ActivityIndicator style={styles.imageLoader} size="small" color="#555" />
          )}
        </View>
        <Text style={styles.cardLabel} numberOfLines={1}>
          {selected ? '✅ ' : ''}
          {item.category.charAt(0).toUpperCase() + item.category.slice(1)}
        </Text>
        <Text style={styles.cardSub}>{item.color}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      {loading && <ActivityIndicator size="large" style={{ marginTop: 20 }} />}
      <FlatList
        contentContainerStyle={styles.grid}
        data={wardrobe}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.row}
        ListEmptyComponent={
          !loading ? <Text style={styles.empty}>No wardrobe items found.</Text> : null
        }
        refreshing={loading}
        onRefresh={fetchWardrobe}
        extraData={selectedIds}
      />
      {selectedIds.length > 0 && (
        <View style={styles.deleteBar}>
          <Text style={styles.deleteText}>{selectedIds.length} selected</Text>
          <Button title="Delete Selected" color="#D32F2F" onPress={handleDeleteSelected} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    padding: 16,
    paddingBottom: 90,
  },
  row: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  card: {
    width: itemWidth,
    borderRadius: 10,
    backgroundColor: '#f9f9f9',
    padding: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#eee',
  },
  selectedCard: {
    borderColor: '#3887fd',
    backgroundColor: '#e7f0ff',
  },
  imageWrapper: {
    position: 'relative',
    borderRadius: 8,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: 140,
    resizeMode: 'cover',
    backgroundColor: '#ccc',
  },
  imageLoader: {
    position: 'absolute',
    top: '40%',
    left: '40%',
    zIndex: 10,
  },
  cardLabel: {
    marginTop: 10,
    fontWeight: 'bold',
    fontSize: 15,
    color: '#333',
  },
  cardSub: {
    fontSize: 13,
    color: '#666',
  },
  empty: {
    textAlign: 'center',
    marginTop: 50,
    fontSize: 17,
    color: '#999',
  },
  deleteBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    backgroundColor: '#fff',
    borderTopColor: '#ddd',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 8,
  },
  deleteText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#D32F2F',
  },
});
