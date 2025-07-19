import React, { useState } from 'react';
import {
  View,
  Text,
  Button,
  Image,
  ActivityIndicator,
  StyleSheet,
  Alert,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import * as ImagePicker from 'expo-image-picker';
import NetInfo from '@react-native-community/netinfo';
import { auth, db, storage } from '../firebase.ts';
import { collection, addDoc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { analyzeImage } from '../utils/analyzeImage.ts';
import { categoryMap } from '../utils/categoryMap.ts';
import { colors, colorSwatchHex, colorMap } from '../utils/colorMap.ts';

// ✅ Fix for categories reference issue
export const categories = Object.values(categoryMap);

function fuzzyMap(val: string, map: Record<string, string>) {
  if (!val) return '';
  let key = val.replace(/[\s\-]/g, '').toLowerCase();
  if (map[key]) return map[key];
  for (const k in map) {
    if (key.includes(k)) return map[k];
  }
  for (const v of Object.values(map)) {
    if (v.toLowerCase() === key) return v;
  }
  return '';
}

function suggestLikely(val: string, pool: string[]) {
  if (!val) return [];
  const valL = val.toLowerCase();
  return pool.filter(
    (c) =>
      c.toLowerCase().includes(valL) ||
      valL.includes(c.toLowerCase()) ||
      getEditDistance(valL, c.toLowerCase()) <= 2
  );
}

function getEditDistance(a: string, b: string) {
  if (!a || !b) return 99;
  const matrix = Array(a.length + 1)
    .fill(0)
    .map(() => Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      matrix[i][j] =
        a[i - 1] === b[j - 1]
          ? matrix[i - 1][j - 1]
          : 1 + Math.min(matrix[i - 1][j], matrix[i][j - 1], matrix[i - 1][j - 1]);
  return matrix[a.length][b.length];
}

function ambiguousCategory(aiRawCategory: string, mapped: string, confidence: number | null) {
  if (
    !mapped ||
    mapped === '' ||
    (confidence !== null && confidence < 0.7) ||
    ['balance', 'sleeve', 'clothing', 'textile'].includes(aiRawCategory?.toLowerCase?.())
  ) {
    return true;
  }
  return false;
}

function ambiguousColor(aiRawColor: string, mapped: string, confidence: number | null) {
  if (
    !mapped ||
    mapped === '' ||
    (confidence !== null && confidence < 0.7) ||
    ['textile', 'linen', 'material'].includes(aiRawColor?.toLowerCase?.())
  ) {
    return true;
  }
  return false;
}

export default function AddItemScreen() {
  const [image, setImage] = useState<string | null>(null);
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [aiRawColor, setAiRawColor] = useState('');
  const [aiRawCategory, setAiRawCategory] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [addSuccess, setAddSuccess] = useState(false);
  const [savePressed, setSavePressed] = useState(false);

  const runAnalysis = async (uri: string) => {
    setAnalyzing(true);
    try {
      const ai = await analyzeImage(uri);
      setAiRawCategory(ai.category || '');
      setAiRawColor(ai.color || '');
      setCategory(fuzzyMap(ai.category, categoryMap));
      setColor(fuzzyMap(ai.color, colorMap));
      if (ai.confidence !== undefined) setConfidence(ai.confidence);
    } catch (e: any) {
      Alert.alert('Image analysis failed', e.message || String(e));
    }
    setAnalyzing(false);
  };

  const pickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission required', 'Please allow access to your photos.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      });
      if (!result.canceled) {
        setImage(result.assets[0].uri);
        setCategory('');
        setColor('');
        setConfidence(null);
        setAiRawColor('');
        setAiRawCategory('');
        await runAnalysis(result.assets[0].uri);
      }
    } catch (e: any) {
      Alert.alert('Image picker error', e.message || String(e));
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission required', 'Please allow access to your camera.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        quality: 0.8,
      });
      if (!result.canceled) {
        setImage(result.assets[0].uri);
        setCategory('');
        setColor('');
        setConfidence(null);
        setAiRawColor('');
        setAiRawCategory('');
        await runAnalysis(result.assets[0].uri);
      }
    } catch (e: any) {
      Alert.alert('Camera error', e.message || String(e));
    }
  };

  const handleSave = async () => {
    if (!image || !category || !color) {
      Alert.alert('Missing Data', 'Please pick an image, category, and color!');
      return;
    }
    if (savePressed) return;
    setSavePressed(true);
    setUploading(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('No user');
      const net = await NetInfo.fetch();
      if (!net.isConnected) throw new Error('No network connection!');
      let response = await fetch(image);
      let blob = await response.blob();
      const storageRef = ref(storage, `wardrobeItems/${uid}/${Date.now()}`);
      await uploadBytes(storageRef, blob);
      const imageUrl = await getDownloadURL(storageRef);

      const docRef = await addDoc(collection(db, 'users', uid, 'wardrobeItems'), {
        category,
        color,
        imageUrl,
        confidence: confidence ?? undefined,
        aiRawColor,
        aiRawCategory,
        createdAt: new Date(),
      });

      await setDoc(docRef, { id: docRef.id }, { merge: true });

      setAddSuccess(true);
      setImage(null);
      setCategory('');
      setColor('');
      setAiRawColor('');
      setAiRawCategory('');
      setConfidence(null);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to add item');
    } finally {
      setUploading(false);
      setSavePressed(false);
    }
  };

  const handleAddAnother = () => {
    setAddSuccess(false);
    setImage(null);
    setCategory('');
    setColor('');
    setAiRawColor('');
    setAiRawCategory('');
    setConfidence(null);
  };

  const suggestedCat = ambiguousCategory(aiRawCategory, category, confidence)
    ? suggestLikely(aiRawCategory, categories)
    : [];

  const suggestedCol = ambiguousColor(aiRawColor, color, confidence)
    ? suggestLikely(aiRawColor, colors)
    : [];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Add a New Wardrobe Item</Text>
      <Button title="Pick Image From Gallery" onPress={pickImage} />
      <View style={{ height: 12 }} />
      <Button title="Take Photo" onPress={takePhoto} />
      {image && <Image source={{ uri: image }} style={styles.imgPreview} />}
      {analyzing && (
        <View style={{ alignItems: 'center', marginVertical: 10 }}>
          <ActivityIndicator />
          <Text style={{ color: '#3887fd' }}>Analyzing image...</Text>
        </View>
      )}
      {confidence !== null && (
        <Text style={{ color: '#888', marginBottom: 4 }}>
          AI confidence: {(confidence * 100).toFixed(1)}%
        </Text>
      )}
      {aiRawColor !== '' && (
        <Text style={styles.aiColorNote}>
          <Text style={{ fontWeight: 'bold' }}>AI detected color: </Text>
          <Text style={{ color: '#3887fd' }}>{aiRawColor}</Text>
          {color && color !== aiRawColor && (
            <Text style={{ color: '#888' }}> (mapped: {color})</Text>
          )}
        </Text>
      )}
      {suggestedCol.length > 0 && (
        <View style={styles.quickFixContainer}>
          <Text style={{ color: '#b22', fontWeight: 'bold', marginBottom: 4 }}>
            Uncertain color. Quick-pick:
          </Text>
          {suggestedCol.map((col: string) => (
            <TouchableOpacity
              key={col}
              style={[
                styles.quickFixBtn,
                { backgroundColor: colorSwatchHex[col] || '#ddd' },
              ]}
              onPress={() => setColor(col)}
            >
              <Text style={{ color: col === 'White' ? '#333' : '#fff', fontWeight: 'bold' }}>
                {col}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {aiRawCategory !== '' && (
        <Text style={styles.aiColorNote}>
          <Text style={{ fontWeight: 'bold' }}>AI detected category: </Text>
          <Text style={{ color: '#3887fd' }}>{aiRawCategory}</Text>
          {category && category !== aiRawCategory && (
            <Text style={{ color: '#888' }}> (mapped: {category})</Text>
          )}
        </Text>
      )}
      {suggestedCat.length > 0 && (
        <View style={styles.quickFixContainer}>
          <Text style={{ color: '#b22', fontWeight: 'bold', marginBottom: 4 }}>
            Uncertain category. Quick-pick:
          </Text>
          {suggestedCat.map((cat: string) => (
            <TouchableOpacity
              key={cat}
              style={[
                styles.quickFixBtn,
                { backgroundColor: '#f0f0f0', borderWidth: 1, borderColor: '#3887fd' },
              ]}
              onPress={() => setCategory(cat)}
            >
              <Text style={{ color: '#3887fd', fontWeight: 'bold' }}>
                {cat.charAt(0).toUpperCase() + cat.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <Text style={styles.label}>Category:</Text>
      <Picker
        selectedValue={category}
        onValueChange={setCategory}
        style={styles.picker}
        enabled={!analyzing && !!image}
      >
        <Picker.Item label="Select Category" value="" />
        {categories.map((cat: string) => (
          <Picker.Item key={cat} label={cat.charAt(0).toUpperCase() + cat.slice(1)} value={cat} />
        ))}
      </Picker>
      <Text style={styles.label}>Color:</Text>
      <View style={styles.swatchRow}>
        {colors.map((col: string) => (
          <TouchableOpacity
            key={col}
            style={[
              styles.swatch,
              { backgroundColor: colorSwatchHex[col] },
              color === col && styles.selectedSwatch,
            ]}
            onPress={() => setColor(col)}
            disabled={analyzing || !image}
          >
            {color === col && <Text style={styles.swatchCheck}>✓</Text>}
          </TouchableOpacity>
        ))}
      </View>
      <Picker
        selectedValue={color}
        onValueChange={setColor}
        style={styles.picker}
        enabled={!analyzing && !!image}
      >
        <Picker.Item label="Select Color" value="" />
        {colors.map((col: string) => (
          <Picker.Item key={col} label={col} value={col} />
        ))}
      </Picker>
      <View style={{ height: 16 }} />
      <Button
        title={uploading ? 'Uploading...' : 'Save Item'}
        onPress={handleSave}
        disabled={uploading || analyzing}
      />
      {(uploading || analyzing) && <ActivityIndicator style={{ marginTop: 12 }} />}
      {addSuccess && (
        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <Text style={{ color: 'green', fontWeight: 'bold' }}>Item Added!</Text>
          <Button title="Add Another" onPress={handleAddAnother} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, backgroundColor: '#fff' },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  label: { marginTop: 16, marginBottom: 6, fontWeight: '500' },
  picker: { marginBottom: 12, backgroundColor: '#f0f0f0', borderRadius: 6 },
  imgPreview: { width: '100%', height: 220, borderRadius: 12, marginTop: 18, marginBottom: 10 },
  aiColorNote: { color: '#333', marginBottom: 4 },
  swatchRow: { flexDirection: 'row', marginVertical: 8, flexWrap: 'wrap', justifyContent: 'center' },
  swatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginHorizontal: 6,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: '#eee',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedSwatch: {
    borderColor: '#3887fd',
    borderWidth: 3,
  },
  swatchCheck: {
    color: '#222',
    fontWeight: 'bold',
    fontSize: 16,
  },
  quickFixContainer: { alignItems: 'center', marginBottom: 6 },
  quickFixBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 14,
    margin: 3,
    minWidth: 50,
    alignItems: 'center',
  },
});
