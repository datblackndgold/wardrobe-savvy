import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { auth, db } from '../firebase.ts';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types.ts';

const STYLE_OPTIONS = [
  'Minimalist', 'Streetwear', 'Athleisure', 'Classic', 'Business',
  'Bohemian', 'Sporty', 'Formal', 'Trendy', 'Vintage', 'Preppy',
  'Punk', 'Y2K', 'Goth', 'Outdoorsy', 'Casual', 'Artsy'
];

const skinToneOptions = [
  'Fair', 'Light', 'Medium', 'Olive', 'Tan', 'Brown', 'Dark', 'Deep'
];

const bodyTypeOptions = [
  'Ectomorph (Lean)', 'Mesomorph (Muscular)', 'Endomorph (Curvy)', 'Athletic',
  'Petite', 'Tall', 'Plus Size', 'Slim Thick', 'Broad Shoulders',
  'Pear-Shaped', 'Hourglass', 'Rectangle', 'Inverted Triangle'
];

export default function ProfileSetupScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList, 'ProfileSetup'> }) {
  const [skinTone, setSkinTone] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [preferredStyles, setPreferredStyles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // If navigation is not passed as a prop, fallback to useNavigation
  const nav = navigation || useNavigation();

  useEffect(() => {
    const loadProfile = async () => {
      try {
        setLoading(true);
        const uid = auth.currentUser?.uid;
        if (!uid) throw new Error('User not logged in');
        const docRef = doc(db, 'users', uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          setSkinTone(data.skinTone || '');
          setBodyType(data.bodyType || '');
          setPreferredStyles(Array.isArray(data.preferredStyles) ? data.preferredStyles : []);
        }
      } catch (err) {
        console.error('Error loading profile:', err);
        Alert.alert('Error', 'Could not load profile.');
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, []);

  const saveProfile = async () => {
    if (!skinTone || !bodyType) {
      Alert.alert('Missing Info', 'Please select both skin tone and body type.');
      return;
    }
    try {
      setSaving(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');
      await setDoc(doc(db, 'users', uid), {
        skinTone,
        bodyType,
        preferredStyles,
      }, { merge: true });
      Alert.alert('Success', 'Your profile has been saved.');
      if (nav?.canGoBack?.()) nav.goBack();
    } catch (err) {
      console.error('Error saving profile:', err);
      Alert.alert('Error', 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSkinTone('');
    setBodyType('');
    setPreferredStyles([]);
    Alert.alert('Reset', 'Your selections have been cleared.');
  };

  const toggleStyle = (style: string) => {
    setPreferredStyles(prev =>
      prev.includes(style) ? prev.filter(s => s !== style) : [...prev, style]
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => nav.goBack()}
          hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
        >
          <Ionicons name="arrow-back" size={28} color="#222" />
        </TouchableOpacity>
        <ActivityIndicator size="large" color="#3887fd" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Back Button */}
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => nav.goBack()}
        hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      >
        <Ionicons name="arrow-back" size={28} color="#222" />
      </TouchableOpacity>

      <Text style={[styles.header, { marginTop: 36 }]}>Complete Your Style Profile</Text>

      <Text style={styles.label}>Skin Tone</Text>
      <View style={styles.pickerWrapper}>
        <Picker selectedValue={skinTone} onValueChange={setSkinTone}>
          <Picker.Item label="Select Skin Tone" value="" />
          {skinToneOptions.map(tone => (
            <Picker.Item key={tone} label={tone} value={tone} />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Body Type</Text>
      <View style={styles.pickerWrapper}>
        <Picker selectedValue={bodyType} onValueChange={setBodyType}>
          <Picker.Item label="Select Body Type" value="" />
          {bodyTypeOptions.map(type => (
            <Picker.Item key={type} label={type} value={type} />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Preferred Styles</Text>
      <Text style={styles.helperText}>Tap to select multiple</Text>
      <View style={styles.tagList}>
        {STYLE_OPTIONS.map(style => (
          <TouchableOpacity
            key={style}
            style={[styles.tag, preferredStyles.includes(style) && styles.tagSelected]}
            onPress={() => toggleStyle(style)}
          >
            <Text style={[styles.tagText, preferredStyles.includes(style) && styles.tagTextSelected]}>
              {style}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.buttonGroup}>
        <TouchableOpacity
          style={[styles.button, styles.saveButton]}
          onPress={saveProfile}
          disabled={saving}
        >
          <Text style={styles.buttonText}>{saving ? 'Saving...' : 'Save Profile'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.resetButton]}
          onPress={handleReset}
          disabled={saving}
        >
          <Text style={styles.resetText}>Reset</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    backgroundColor: '#fff',
  },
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
  header: {
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 20,
    color: '#222',
    // marginTop: 36,  // now set inline above
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
    marginTop: 16,
    color: '#333',
  },
  helperText: {
    fontSize: 13,
    color: '#888',
    marginBottom: 8,
  },
  pickerWrapper: {
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ccc',
  },
  tagList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 6,
    marginBottom: 16,
  },
  tag: {
    borderWidth: 1,
    borderColor: '#3887fd',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
    marginBottom: 10,
    backgroundColor: '#fff',
  },
  tagSelected: {
    backgroundColor: '#3887fd',
  },
  tagText: {
    color: '#3887fd',
    fontWeight: 'bold',
  },
  tagTextSelected: {
    color: '#fff',
  },
  buttonGroup: {
    marginTop: 24,
    alignItems: 'center',
  },
  button: {
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 10,
    marginBottom: 12,
    minWidth: 200,
    alignItems: 'center',
  },
  saveButton: {
    backgroundColor: '#3887fd',
  },
  resetButton: {
    backgroundColor: '#f0f0f0',
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  resetText: {
    color: '#666',
    fontWeight: '600',
    fontSize: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
});
