import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Button,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { useRoute, useNavigation } from '@react-navigation/native';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { deleteObject, ref as storageRef } from 'firebase/storage';
import { auth, db, storage } from '../firebase.ts';

// Cleaned, alphabetized color list (can be shared with AddItemScreen)
const colors = [
  'Beige', 'Black', 'Blue', 'Brown', 'Burgundy', 'Charcoal', 'Coral', 'Gold',
  'Gray', 'Green', 'Ivory', 'Khaki', 'Maroon', 'Navy', 'Olive', 'Orange',
  'Peach', 'Pink', 'Purple', 'Red', 'Silver', 'Tan', 'Teal', 'Turquoise',
  'White', 'Yellow',
];

// Alphabetized category list (shared with AddItemScreen ideally)
const categories = [
  'ankle boots', 'apron', 'armband', 'athletic shoes', 'athletic socks',
  'baby bodysuit', 'backpack', 'bag', 'ballet flats', 'baseball cap',
  'basketball shoes', 'beanie', 'belt', 'beret', 'bikini', 'blazer', 'blouse',
  'board shorts', 'boat shoes', 'boots', 'bow tie', 'boxers', 'bracelet',
  'briefs', 'bucket hat', 'cap', 'cape', 'cargo shorts', 'cardigan',
  'chelsea boots', 'chukka boots', 'clutch', 'cleats', 'combat boots',
  'compression socks', 'compression tights', 'costume', 'crew socks',
  'crop top', 'culottes', 'cycling shorts', 'dashiki', 'denim jacket',
  'derby shoes', 'dress', 'dress shirt', 'dress shoe', 'duck boots',
  'earmuffs', 'espadrilles', 'fanny pack', 'flats', 'flip flops', 'gloves',
  'gown', 'handbag', 'hat', 'headband', 'heels', 'high heels', 'hiking boots',
  'hosiery', 'hoodie', 'jacket', 'jeans', 'jersey', 'joggers', 'jumper',
  'jumpsuit', 'kaftan', 'kimono', 'knee high socks', 'kurta', 'lab coat',
  'leather jacket', 'leotard', 'leggings', 'loafers', 'long sleeve', 'mask',
  'maxi skirt', 'mini skirt', 'mittens', 'monk strap', 'moccasins',
  'nightgown', 'onesie', 'overcoat', 'oxfords', 'pajamas', 'pants', 'parka',
  'peacoat', 'platforms', 'polo shirt', 'poncho', 'pullover', 'rain boots',
  'raincoat', 'rash guard', 'robe', 'romper', 'rompers', 'running shoes',
  'sandals', 'sarong', 'scarf', 'scrubs', 'shawl', 'shirt', 'shorts', 'shoes',
  'singlet', 'skate shoes', 'skirt', 'slides', 'slacks', 'slippers',
  'snow boots', 'socks', 'sports bra', 'stockings', 'suit', 'sun hat',
  'suspenders', 'sweater', 'sweatpants', 'sweatshirt', 'swimsuit', 't-shirt',
  'tank top', 'tan', 'tennis shoes', 'thobe', 'thigh high socks', 'tie',
  'tights', 'trench coat', 'trousers', 'tube top', 'tutu', 'umbrella',
  'undershirt', 'uniform', 'vest', 'visor', 'wallet', 'watch', 'wedges',
  'wellington boots', 'windbreaker', 'work boots', 'wristband'
];

type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
};

export default function EditItemScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { item } = route.params as { item: WardrobeItem };

  const [category, setCategory] = useState(item.category);
  const [color, setColor] = useState(item.color);
  const [imageUrl, setImageUrl] = useState(item.imageUrl);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchItem = async () => {
      setLoading(true);
      try {
        const uid = auth.currentUser?.uid;
        if (!uid) throw new Error('User not logged in');
        const docRef = doc(db, 'users', uid, 'wardrobeItems', item.id);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as WardrobeItem;
          setCategory(data.category || '');
          setColor(data.color || '');
          setImageUrl(data.imageUrl || '');
        }
      } catch (e) {
        console.error('Error loading item:', e);
        Alert.alert('Error loading item', e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    };
    fetchItem();
  }, [item.id]);

  const handleSave = async () => {
    setLoading(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');
      await setDoc(
        doc(db, 'users', uid, 'wardrobeItems', item.id),
        { category, color, imageUrl },
        { merge: true }
      );
      Alert.alert('Saved', 'Wardrobe item updated successfully.');
      navigation.goBack();
    } catch (e) {
      console.error('Error updating item:', e);
      Alert.alert('Update Failed', e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    setLoading(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');
      await deleteDoc(doc(db, 'users', uid, 'wardrobeItems', item.id));
      if (imageUrl) {
        const decodePath = decodeURIComponent(
          imageUrl.split('/o/')[1]?.split('?')[0] || ''
        );
        if (decodePath) {
          const imageRef = storageRef(storage, decodePath);
          await deleteObject(imageRef);
        }
      }
      Alert.alert('Deleted', 'Item and its image have been removed.');
      navigation.goBack();
    } catch (e) {
      console.error('Error deleting item:', e);
      Alert.alert('Deletion Failed', e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.header}>Edit Wardrobe Item</Text>
      <Image
        source={imageUrl ? { uri: imageUrl } : require('../../assets/placeholder.png')}
        style={styles.image}
      />

      <Text style={styles.label}>Category</Text>
      <View style={styles.pickerWrapper}>
        <Picker selectedValue={category} onValueChange={setCategory}>
          <Picker.Item label="Select Category" value="" />
          {categories.map((cat) => (
            <Picker.Item
              key={cat}
              label={cat.charAt(0).toUpperCase() + cat.slice(1)}
              value={cat}
            />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Color</Text>
      <View style={styles.pickerWrapper}>
        <Picker selectedValue={color} onValueChange={setColor}>
          <Picker.Item label="Select Color" value="" />
          {colors.map((col) => (
            <Picker.Item key={col} label={col} value={col} />
          ))}
        </Picker>
      </View>

      {loading ? (
        <ActivityIndicator size="large" />
      ) : (
        <>
          <Button title="Save Changes" onPress={handleSave} />
          <View style={{ height: 12 }} />
          <Button
            title="Delete Item"
            color="#d32f2f"
            onPress={() => {
              Alert.alert(
                'Confirm Deletion',
                'Are you sure you want to permanently delete this item?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: handleDelete },
                ]
              );
            }}
          />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, backgroundColor: '#fff' },
  header: { fontSize: 22, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  image: {
    width: '100%',
    height: 200,
    borderRadius: 10,
    marginBottom: 20,
    backgroundColor: '#eee',
  },
  label: { fontSize: 16, marginTop: 12 },
  pickerWrapper: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    marginBottom: 12,
    overflow: 'hidden',
    backgroundColor: '#f8f8f8',
  },
});
