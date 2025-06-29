// src/screens/AddItemScreen.tsx

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Button,
  Image,
  ActivityIndicator,
  StyleSheet,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { getAuth } from 'firebase/auth';
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
} from 'firebase/storage';
import {
  getFirestore,
  collection,
  addDoc,
} from 'firebase/firestore';
import { uriToBlob } from '../utils/uriToBlob';
import { analyzeImage } from '../utils/analyzeImage';

export default function AddItemScreen() {
  const auth = getAuth();
  const storage = getStorage();
  const db = getFirestore();
  const uid = auth.currentUser?.uid;

  const [localUri, setLocalUri] = useState<string | null>(null);
  const [detectedCategory, setDetectedCategory] = useState<string>('');
  const [detectedColor, setDetectedColor] = useState<string>('');
  const [confidence, setConfidence] = useState<number>(0);
  const [categoryOverride, setCategoryOverride] = useState<string>('');
  const [colorOverride, setColorOverride] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);

  const takePhoto = async (): Promise<void> => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });
    if (!result.canceled) {
      handleImageSelection(result.assets[0].uri);
    }
  };

  const pickImage = async (): Promise<void> => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });
    if (!result.canceled) {
      handleImageSelection(result.assets[0].uri);
    }
  };

  const handleImageSelection = async (uri: string): Promise<void> => {
    setLocalUri(uri);
    setIsAnalyzing(true);
    try {
      const { category, color, confidence: conf } = await analyzeImage(uri);
      setDetectedCategory(category);
      setDetectedColor(color);
      setConfidence(conf);
      setCategoryOverride(category);
      setColorOverride(color);
    } catch (err) {
      console.error('AI analysis failed:', err);
      Alert.alert('Error', 'Could not analyze image.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const addItem = async (): Promise<void> => {
    if (!localUri || !uid) {
      Alert.alert('No image', 'Please select or take a photo first.');
      return;
    }
    setUploading(true);
    try {
      const blob = await uriToBlob(localUri);
      const fileName = `${uid}/${Date.now()}`;
      const storageRef = ref(storage, `wardrobeItems/${fileName}`);
      await uploadBytes(storageRef, blob);
      const imageUrl = await getDownloadURL(storageRef);
      await addDoc(collection(db, 'users', uid, 'wardrobeItems'), {
        category: categoryOverride.trim(),
        color: colorOverride.trim(),
        imageUrl,
        confidence,
        createdAt: new Date(),
      });
      Alert.alert('Success', 'Item added to your wardrobe!');
      setLocalUri(null);
      setDetectedCategory('');
      setDetectedColor('');
      setCategoryOverride('');
      setColorOverride('');
      setConfidence(0);
    } catch (err) {
      console.error('Upload failed:', err);
      Alert.alert('Error', 'Could not save item.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Button title="Take Photo" onPress={takePhoto} />
      <View style={styles.spacing}>
        <Button title="Pick from Library" onPress={pickImage} />
      </View>

      {localUri && <Image source={{ uri: localUri }} style={styles.imagePreview} />}

      {isAnalyzing && <ActivityIndicator size="large" style={styles.spacing} />}

      {localUri && !isAnalyzing && (
        <View style={styles.form}>
          <Text style={styles.label}>
            Detected Category: <Text style={styles.bold}>{detectedCategory}</Text>
          </Text>
          <Text style={styles.label}>
            Detected Color: <Text style={styles.bold}>{detectedColor}</Text>
          </Text>
          <Text style={styles.label}>
            Confidence:{' '}
            <Text style={styles.bold}>{(confidence * 100).toFixed(1)}%</Text>
          </Text>

          <Text style={styles.label}>Override Category:</Text>
          <TextInput
            style={styles.input}
            value={categoryOverride}
            onChangeText={setCategoryOverride}
            placeholder="e.g. Jacket"
          />

          <Text style={styles.label}>Override Color:</Text>
          <TextInput
            style={styles.input}
            value={colorOverride}
            onChangeText={setColorOverride}
            placeholder="e.g. Navy"
          />

          <View style={styles.spacing}>
            <Button
              title={uploading ? 'Saving...' : 'Add to Wardrobe'}
              onPress={addItem}
              disabled={uploading}
            />
          </View>
        </View>
      )}

      {uploading && <ActivityIndicator size="large" style={styles.spacing} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  spacing: { marginTop: 16 },
  imagePreview: { width: '100%', height: 300, marginTop: 16, borderRadius: 8 },
  form: { marginTop: 24 },
  label: { fontSize: 16, marginTop: 12 },
  bold: { fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 4,
    padding: 8,
    marginTop: 8,
  },
});
