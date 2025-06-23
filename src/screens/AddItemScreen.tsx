import React, { useState } from 'react';
import {
  View,
  Text,
  Button,
  Image,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { addDoc, collection } from 'firebase/firestore';
import { storage, db, auth } from '../firebase';
import { analyzeImage } from '../utils/analyzeImage';
import { uriToBlob } from '../utils/uriToBlob';

const CLOTHING_CATEGORIES = [
  'shirt', 't-shirt', 'jeans', 'pants', 'dress', 'jacket',
  'hoodie', 'sweater', 'coat', 'shorts', 'skirt', 'blouse', 'suit'
];

const AddItemScreen = () => {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [confidence, setConfidence] = useState(0);

  const handleImagePick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });

    if (!result.canceled) {
      const uri = result.assets[0].uri;
      setImageUri(uri);
      await analyze(uri);
    }
  };

  const handleTakePicture = async () => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });

    if (!result.canceled) {
      const uri = result.assets[0].uri;
      setImageUri(uri);
      await analyze(uri);
    }
  };

  const analyze = async (uri: string) => {
    try {
      const result = await analyzeImage(uri);
      const detectedCategory = result.category?.toLowerCase();

      if (!detectedCategory || !CLOTHING_CATEGORIES.includes(detectedCategory)) {
        Alert.alert('Invalid Item', 'No clothing detected. Please select a wardrobe item.');
        setImageUri(null);
        setCategory('');
        setColor('');
        setConfidence(0);
        return;
      }

      setCategory(result.category);
      setColor(result.color);
      setConfidence(result.confidence);
    } catch (error) {
      console.error('AI analysis failed:', error);
      Alert.alert('AI Error', 'Failed to analyze image. Try another.');
    }
  };

  const uploadItem = async () => {
    if (!imageUri || !auth.currentUser) return;

    if (!category || !color) {
      Alert.alert('Missing Info', 'Please confirm the category and color before uploading.');
      return;
    }

    setUploading(true);
    try {
      const uid = auth.currentUser.uid;
      const imageBlob = await uriToBlob(imageUri);
      const imageRef = ref(storage, `clothing/${uid}/${Date.now()}`);
      await uploadBytes(imageRef, imageBlob);
      const imageUrl = await getDownloadURL(imageRef);

      await addDoc(collection(db, 'users', uid, 'wardrobe'), {
        imageUrl,
        category,
        color,
        confidence,
      });

      Alert.alert('Success', 'Wardrobe item uploaded!');
      setImageUri(null);
      setCategory('');
      setColor('');
      setConfidence(0);
    } catch (error) {
      console.error('Upload failed:', error);
      Alert.alert('Upload Error', 'Could not upload item.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Add New Wardrobe Item</Text>
      <Button title="Pick from Gallery" onPress={handleImagePick} />
      <Button title="Take a Picture" onPress={handleTakePicture} />

      {imageUri && <Image source={{ uri: imageUri }} style={styles.image} />}

      <TextInput
        placeholder="Category"
        value={category}
        onChangeText={setCategory}
        style={styles.input}
      />
      <TextInput
        placeholder="Color"
        value={color}
        onChangeText={setColor}
        style={styles.input}
      />
      <Text>Confidence: {confidence.toFixed(2)}</Text>
      <Button
        title={uploading ? 'Uploading...' : 'Upload'}
        onPress={uploadItem}
        disabled={uploading}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    marginVertical: 10,
  },
  image: {
    width: 200,
    height: 300,
    marginVertical: 20,
  },
  input: {
    borderBottomWidth: 1,
    width: '100%',
    marginBottom: 10,
    padding: 5,
  },
});

export default AddItemScreen;
