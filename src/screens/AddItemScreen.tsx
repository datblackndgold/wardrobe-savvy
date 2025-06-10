import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Button,
  Image,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { storage, db, auth } from '../firebase';
import { analyzeImage } from '../utils/analyzeImage';

export default function AddItemScreen() {
  const [image, setImage] = useState<string | null>(null);
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0]) {
      const selected = result.assets[0];
      setImage(selected.uri);

      try {
        setLoading(true);
        const analysis = await analyzeImage(selected.base64!);
        setCategory(analysis.category);
        setColor(analysis.color);
        setConfidence(analysis.confidence);
      } catch (error) {
        console.error('Error analyzing image:', error);
        Alert.alert('Failed to analyze image');
      } finally {
        setLoading(false);
      }
    }
  };

  const uploadItem = async () => {
    if (!image || !category || !color) {
      Alert.alert('Please fill all fields and select an image.');
      return;
    }

    try {
      setLoading(true);
      const response = await FileSystem.readAsStringAsync(image, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const blob = await fetch(`data:image/jpeg;base64,${response}`).then((res) => res.blob());

      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not authenticated');

      const fileRef = ref(storage, `clothing/${uid}/${Date.now()}.jpg`);
      await uploadBytes(fileRef, blob);
      const imageUrl = await getDownloadURL(fileRef);

      await addDoc(collection(db, 'clothes'), {
        uid,
        imageUrl,
        category,
        color,
        createdAt: serverTimestamp(),
        isFavorite: false,
      });

      Alert.alert('Item added successfully!');
      setImage(null);
      setCategory('');
      setColor('');
      setConfidence(null);
    } catch (error) {
      console.error('Upload error:', error);
      Alert.alert('Failed to upload item');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Add Wardrobe Item</Text>
      <Button title="Pick an Image" onPress={pickImage} />

      {image && <Image source={{ uri: image }} style={styles.image} />}

      <Text style={styles.label}>Category</Text>
      <TextInput
        style={styles.input}
        value={category}
        onChangeText={setCategory}
        placeholder="e.g. T-shirt"
      />

      <Text style={styles.label}>Color</Text>
      <TextInput
        style={styles.input}
        value={color}
        onChangeText={setColor}
        placeholder="e.g. Black"
      />

      {confidence !== null && (
        <Text style={styles.confidence}>
          AI Confidence: {(confidence * 100).toFixed(1)}%
        </Text>
      )}

      {loading ? (
        <ActivityIndicator size="large" color="#000" style={{ marginTop: 16 }} />
      ) : (
        <Button title="Upload Item" onPress={uploadItem} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20 },
  header: { fontSize: 24, marginBottom: 20, textAlign: 'center' },
  label: { marginTop: 16, fontWeight: 'bold' },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    padding: 10,
    marginTop: 4,
    borderRadius: 4,
  },
  image: {
    width: '100%',
    height: 250,
    marginVertical: 12,
    borderRadius: 8,
  },
  confidence: {
    marginTop: 10,
    fontStyle: 'italic',
    color: '#666',
  },
});
