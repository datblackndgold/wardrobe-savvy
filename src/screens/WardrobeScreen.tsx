import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  StyleSheet,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { collection, getDocs, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Picker } from '@react-native-picker/picker';
import { MaterialIcons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/types';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

type WardrobeItem = {
  id: string;
  category: string;
  color: string;
  imageUrl: string;
  isFavorite?: boolean;
};

export default function WardrobeScreen() {
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [filterCategory, setFilterCategory] = useState('All');

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const categories = ['All', 'T-shirt', 'Shirt', 'Pants', 'Shorts', 'Dress', 'Jacket'];

  useEffect(() => {
    fetchItems();
  }, []);

  const fetchItems = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;

    const querySnapshot = await getDocs(collection(db, 'clothes'));
    const data: WardrobeItem[] = [];

    querySnapshot.forEach((docSnap) => {
      const d = docSnap.data();
      if (d.uid === uid) {
        data.push({
          id: docSnap.id,
          category: d.category,
          color: d.color,
          imageUrl: d.imageUrl,
          isFavorite: d.isFavorite || false,
        });
      }
    });

    setItems(data);
  };

  const toggleFavorite = async (item: WardrobeItem) => {
    const itemRef = doc(db, 'clothes', item.id);
    try {
      await updateDoc(itemRef, {
        isFavorite: !item.isFavorite,
      });
      fetchItems();
    } catch (error) {
      Alert.alert('Failed to update favorite');
    }
  };

  const deleteItem = async (itemId: string) => {
    Alert.alert('Delete Item', 'Are you sure you want to delete this item?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDoc(doc(db, 'clothes', itemId));
            fetchItems();
          } catch (error) {
            Alert.alert('Failed to delete item');
          }
        },
      },
    ]);
  };

  const filteredItems =
    filterCategory === 'All'
      ? items
      : items.filter((item) => item.category === filterCategory);

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Your Wardrobe</Text>

      <Picker
        selectedValue={filterCategory}
        onValueChange={(val) => setFilterCategory(val)}
        style={styles.picker}
      >
        {categories.map((cat) => (
          <Picker.Item label={cat} value={cat} key={cat} />
        ))}
      </Picker>

      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.itemCard}>
            <Image source={{ uri: item.imageUrl }} style={styles.image} />
            <Text style={styles.label}>{item.category}</Text>
            <Text style={styles.label}>{item.color}</Text>
            <View style={styles.iconRow}>
              <TouchableOpacity onPress={() => toggleFavorite(item)}>
                <MaterialIcons
                  name={item.isFavorite ? 'star' : 'star-border'}
                  size={28}
                  color={item.isFavorite ? 'gold' : 'gray'}
                />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => navigation.navigate('EditItem', { item })}>
                <MaterialIcons name="edit" size={28} color="blue" style={{ marginLeft: 20 }} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => deleteItem(item.id)}>
                <MaterialIcons name="delete" size={28} color="red" style={{ marginLeft: 20 }} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { fontSize: 24, fontWeight: 'bold', marginBottom: 10 },
  picker: {
    backgroundColor: '#eee',
    marginBottom: 10,
  },
  itemCard: {
    marginBottom: 15,
    padding: 10,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  image: { width: '100%', height: 200, borderRadius: 8, marginBottom: 8 },
  label: { fontSize: 16, marginBottom: 2 },
  iconRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginTop: 6,
  },
});
