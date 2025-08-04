import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  ActivityIndicator,
  StyleSheet,
  Alert,
  ScrollView,
  TouchableOpacity,
  Animated,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import * as ImagePicker from 'expo-image-picker';
import NetInfo from '@react-native-community/netinfo';
import { auth, db, storage } from '../firebase.ts';
import { collection, addDoc, setDoc, getDocs } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { analyzeImage } from '../utils/analyzeImage.ts';
import { categoryMap } from '../utils/categoryMap.ts';
import { colors, colorSwatchHex, colorMap } from '../utils/colorMap.ts';
import Purchases from 'react-native-purchases';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

const categories: string[] = Object.values(categoryMap);

function fuzzyMap(val: string, map: Record<string, string>): string {
  if (!val) return '';
  const key = val.replace(/[\s\-]/g, '').toLowerCase();
  if (map[key]) return map[key];
  for (const k in map) if (key.includes(k)) return map[k];
  for (const v of Object.values(map)) if ((v as string).toLowerCase() === key) return v;
  return '';
}

function getEditDistance(a: string, b: string): number {
  if (!a || !b) return 99;
  const matrix = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      matrix[i][j] = a[i - 1] === b[j - 1]
        ? matrix[i - 1][j - 1]
        : 1 + Math.min(matrix[i - 1][j], matrix[i][j - 1], matrix[i - 1][j - 1]);
    }
  }
  return matrix[a.length][b.length];
}

function suggestLikely(val: string, pool: string[]): string[] {
  const valL = val.toLowerCase();
  return pool.filter(
    (c: string) =>
      c.toLowerCase().includes(valL) ||
      valL.includes(c.toLowerCase()) ||
      getEditDistance(valL, c.toLowerCase()) <= 2
  );
}

function ambiguousCategory(raw: string, mapped: string, conf: number | null): boolean {
  return !mapped || (conf !== null && conf < 0.7) || ['balance', 'sleeve', 'clothing', 'textile'].includes(raw?.toLowerCase?.());
}

function ambiguousColor(raw: string, mapped: string, conf: number | null): boolean {
  return !mapped || (conf !== null && conf < 0.7) || ['textile', 'linen', 'material'].includes(raw?.toLowerCase?.());
}

export default function AddItemScreen() {
  const [image, setImage] = useState<string | null>(null);
  const [category, setCategory] = useState<string>('');
  const [color, setColor] = useState<string>('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [aiRawColor, setAiRawColor] = useState<string>('');
  const [aiRawCategory, setAiRawCategory] = useState<string>('');
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [addSuccess, setAddSuccess] = useState<boolean>(false);
  const [wardrobeCount, setWardrobeCount] = useState<number>(0);
  const [isPro, setIsPro] = useState(false);

  const fadeAnim = useState(new Animated.Value(0))[0];
  const navigation = useNavigation();
  const route = useRoute();

  // 🚩 Universal function to fetch wardrobe count AND Pro status
  const fetchWardrobeCountAndPro = async () => {
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      const snap = await getDocs(collection(db, 'users', uid, 'wardrobeItems'));
      setWardrobeCount(snap.size);

      // === Use entitlement ID from dashboard (update to 'pro' if needed) ===
      // @ts-ignore
      const customerInfo = await Purchases.getCustomerInfo();
      setIsPro(!!customerInfo.entitlements.active['Pro']);
    } catch (e) {
      setIsPro(false);
    }
  };

  useEffect(() => {
    fetchWardrobeCountAndPro();
  }, []);

  // 🔥 Listen for a Pro upgrade callback after purchase/restore
  useEffect(() => {
    if (route.params && typeof route.params.onProUpgrade === "function") {
      // Refetch Pro status immediately after SubscriptionScreen success
      route.params.onProUpgrade();
      // Clear the callback so it doesn't re-run on every render
      navigation.setParams({ onProUpgrade: undefined });
    }
  }, [route.params]);

  const resetForm = () => {
    setImage(null);
    setCategory('');
    setColor('');
    setAiRawColor('');
    setAiRawCategory('');
    setConfidence(null);
    setAddSuccess(false);
    fadeAnim.setValue(0);
  };

  const runAnalysis = async (uri: string) => {
    setAnalyzing(true);
    try {
      const ai = await analyzeImage(uri);
      setAiRawCategory(ai.category || '');
      setAiRawColor(ai.color || '');
      setCategory(fuzzyMap(ai.category, categoryMap));
      setColor(fuzzyMap(ai.color, colorMap));
      setConfidence(ai.confidence ?? null);
    } catch (e: any) {
      Alert.alert('Image analysis failed', e.message || String(e));
    }
    setAnalyzing(false);
  };

  const pickImage = async () => {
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
      const uri = result.assets[0].uri;
      resetForm();
      setImage(uri);
      await runAnalysis(uri);
    }
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Please allow camera access.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality: 0.8,
    });
    if (!result.canceled) {
      const uri = result.assets[0].uri;
      resetForm();
      setImage(uri);
      await runAnalysis(uri);
    }
  };

  // 🚩 Pro Gating Logic: Block free users at 20 items, auto-refresh after upgrade
  const handleSave = async () => {
    if (!isPro && wardrobeCount >= 20) {
      Alert.alert(
        "Upgrade Required",
        "Free accounts can add up to 20 wardrobe items. Upgrade to Pro for unlimited items.",
        [
          {
            text: "Go Pro",
            onPress: () =>
              navigation.navigate('Subscription', {
                onProUpgrade: fetchWardrobeCountAndPro
              }),
          },
          { text: "Cancel", style: "cancel" }
        ]
      );
      return;
    }

    if (!image || !category || !color) {
      Alert.alert('Missing Info', 'Please complete all required fields.');
      return;
    }
    setUploading(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not authenticated.');
      const net = await NetInfo.fetch();
      if (!net.isConnected) throw new Error('No network connection.');
      const blob = await (await fetch(image)).blob();
      const refPath = ref(storage, `wardrobeItems/${uid}/${Date.now()}`);
      await uploadBytes(refPath, blob);
      const imageUrl = await getDownloadURL(refPath);

      const docRef = await addDoc(collection(db, 'users', uid, 'wardrobeItems'), {
        category,
        color,
        imageUrl,
        confidence,
        aiRawColor,
        aiRawCategory,
        createdAt: new Date(),
      });
      await setDoc(docRef, { id: docRef.id }, { merge: true });
      setAddSuccess(true);
      setWardrobeCount(count => count + 1);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }).start();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
    setUploading(false);
  };

  const suggestedCat = ambiguousCategory(aiRawCategory, category, confidence)
    ? suggestLikely(aiRawCategory, categories)
    : [];
  const suggestedCol = ambiguousColor(aiRawColor, color, confidence)
    ? suggestLikely(aiRawColor, colors)
    : [];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* === Back Button === */}
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
        hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      >
        <Ionicons name="arrow-back" size={28} color="#222" />
      </TouchableOpacity>

      <Text style={styles.title}>Add New Wardrobe Item</Text>

      <View style={styles.buttonGroup}>
        <TouchableOpacity style={styles.button} onPress={pickImage}>
          <Text style={styles.buttonText}>Pick from Gallery</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={takePhoto}>
          <Text style={styles.buttonText}>Take a Photo</Text>
        </TouchableOpacity>
      </View>

      {image && (
        <View style={styles.card}>
          <Image source={{ uri: image }} style={styles.image} />
          {confidence !== null && (
            <Text style={styles.meta}>AI Confidence: {(confidence * 100).toFixed(1)}%</Text>
          )}
        </View>
      )}

      {aiRawColor !== '' && (
        <Text style={styles.meta}>AI Detected Color: <Text style={styles.metaValue}>{aiRawColor}</Text></Text>
      )}
      {suggestedCol.length > 0 && (
        <View style={styles.suggestionRow}>
          {suggestedCol.map((col) => (
            <TouchableOpacity
              key={col}
              style={[styles.tag, { backgroundColor: colorSwatchHex[col] || '#ccc' }]}
              onPress={() => setColor(col)}>
              <Text style={styles.tagText}>{col}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {aiRawCategory !== '' && (
        <Text style={styles.meta}>AI Detected Category: <Text style={styles.metaValue}>{aiRawCategory}</Text></Text>
      )}
      {suggestedCat.length > 0 && (
        <View style={styles.suggestionRow}>
          {suggestedCat.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={styles.tag}
              onPress={() => setCategory(cat)}>
              <Text style={styles.tagText}>{cat}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Text style={styles.label}>Category</Text>
      <View style={styles.pickerWrapper}>
        <Picker selectedValue={category} onValueChange={setCategory} enabled={!!image}>
          <Picker.Item label="Select Category" value="" />
          {categories.map((cat) => (
            <Picker.Item key={cat} label={cat} value={cat} />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Color</Text>
      <View style={styles.swatchRow}>
        {colors.map((col) => (
          <TouchableOpacity
            key={col}
            style={[
              styles.swatch,
              { backgroundColor: colorSwatchHex[col] },
              color === col && styles.selectedSwatch
            ]}
            onPress={() => setColor(col)}>
            {color === col && <Text style={styles.check}>✓</Text>}
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity style={[styles.button, uploading && { backgroundColor: '#aaa' }]} onPress={handleSave} disabled={uploading}>
        <Text style={styles.buttonText}>{uploading ? 'Saving...' : 'Save Item'}</Text>
      </TouchableOpacity>

      {addSuccess && (
        <Animated.View style={[styles.successWrap, { opacity: fadeAnim }]}>
          <Text style={styles.successText}>Item added!</Text>
          <TouchableOpacity onPress={resetForm}>
            <Text style={styles.resetText}>Add Another</Text>
          </TouchableOpacity>
        </Animated.View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, backgroundColor: '#f9f9f9', flexGrow: 1 },
  backButton: {
    position: 'absolute',
    top: 12,
    left: 5,
    zIndex: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
  title: { fontSize: 22, fontWeight: 'bold', textAlign: 'center', marginBottom: 16, marginTop: 36 },
  button: { backgroundColor: '#3887fd', padding: 14, borderRadius: 10, marginVertical: 6, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold' },
  card: { backgroundColor: '#fff', padding: 10, borderRadius: 12, marginTop: 12, marginBottom: 20 },
  image: { width: '100%', height: 220, borderRadius: 8 },
  meta: { marginTop: 10, color: '#444' },
  metaValue: { color: '#3887fd', fontWeight: 'bold' },
  label: { fontWeight: '600', marginTop: 20, marginBottom: 6 },
  pickerWrapper: { backgroundColor: '#fff', borderRadius: 6 },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 10 },
  swatch: { width: 32, height: 32, borderRadius: 16, margin: 5, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#ccc' },
  selectedSwatch: { borderColor: '#3887fd', borderWidth: 3 },
  check: { color: '#fff', fontWeight: 'bold' },
  suggestionRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  tag: { paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#eee', borderRadius: 16, marginRight: 8, marginBottom: 8 },
  tagText: { fontWeight: 'bold', color: '#3887fd' },
  successWrap: { alignItems: 'center', marginTop: 20 },
  successText: { color: 'green', fontWeight: 'bold', marginBottom: 8 },
  resetText: { color: '#3887fd', fontWeight: 'bold' },
  buttonGroup: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
});
