import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Button,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { auth, db } from '../firebase.ts';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types.ts';

type ProfileSetupScreenProps = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'ProfileSetup'>;
};

const STYLE_OPTIONS = [
  "Minimalist", "Streetwear", "Athleisure", "Classic", "Business",
  "Bohemian", "Sporty", "Formal", "Trendy", "Vintage", "Preppy",
  "Punk", "Y2K", "Goth", "Outdoorsy", "Casual", "Artsy"
];

const skinToneOptions = [
  'Fair', 'Light', 'Medium', 'Olive', 'Tan', 'Brown', 'Dark', 'Deep'
];

const bodyTypeOptions = [
  'Ectomorph (Lean)', 'Mesomorph (Muscular)', 'Endomorph (Curvy)', 'Athletic',
  'Petite', 'Tall', 'Plus Size', 'Slim Thick', 'Broad Shoulders',
  'Pear-Shaped', 'Hourglass', 'Rectangle', 'Inverted Triangle'
];

export default function ProfileSetupScreen({ navigation }: ProfileSetupScreenProps) {
  const [skinTone, setSkinTone] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [preferredStyles, setPreferredStyles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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
      Alert.alert('Please select both skin tone and body type.');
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
      Alert.alert('Profile saved!');
      if (navigation?.canGoBack()) navigation.goBack();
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
    Alert.alert('Selections have been reset.');
  };

  const toggleStyle = (style: string) => {
    setPreferredStyles(prev =>
      prev.includes(style)
        ? prev.filter(s => s !== style)
        : [...prev, style]
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3887fd" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.header}>Complete Your Style Profile</Text>

      <Text style={styles.label}>Skin Tone</Text>
      <View style={styles.pickerWrapper}>
        <Picker selectedValue={skinTone} onValueChange={setSkinTone}>
          <Picker.Item label="Select Skin Tone" value="" />
          {skinToneOptions.map((tone) => (
            <Picker.Item key={tone} label={tone} value={tone} />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Body Type</Text>
      <View style={styles.pickerWrapper}>
        <Picker selectedValue={bodyType} onValueChange={setBodyType}>
          <Picker.Item label="Select Body Type" value="" />
          {bodyTypeOptions.map((type) => (
            <Picker.Item key={type} label={type} value={type} />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Preferred Styles (tap to select)</Text>
      <View style={styles.styleTagRow}>
        {STYLE_OPTIONS.map((style) => (
          <TouchableOpacity
            key={style}
            style={[
              styles.styleTagBtn,
              preferredStyles.includes(style) && styles.styleTagBtnSelected,
            ]}
            onPress={() => toggleStyle(style)}
          >
            <Text style={[
              styles.styleText,
              preferredStyles.includes(style) && styles.styleTextSelected
            ]}>
              {style}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.buttonGroup}>
        <TouchableOpacity
          style={[styles.btn, styles.saveBtn]}
          onPress={saveProfile}
          disabled={saving}
        >
          <Text style={styles.btnText}>{saving ? 'Saving...' : 'Save Profile'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btn, styles.resetBtn]}
          onPress={handleReset}
          disabled={saving}
        >
          <Text style={[styles.btnText, { color: '#666' }]}>Reset</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20 },
  header: {
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 20,
    color: '#222',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 16,
    color: '#333',
  },
  pickerWrapper: {
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ccc',
  },
  styleTagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  styleTagBtn: {
    borderWidth: 1,
    borderColor: '#3887fd',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    margin: 6,
    backgroundColor: '#fff',
  },
  styleTagBtnSelected: {
    backgroundColor: '#3887fd',
  },
  styleText: {
    color: '#3887fd',
    fontWeight: 'bold',
  },
  styleTextSelected: {
    color: '#fff',
  },
  buttonGroup: {
    marginTop: 24,
    alignItems: 'center',
  },
  btn: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginBottom: 12,
    minWidth: 180,
    alignItems: 'center',
  },
  saveBtn: {
    backgroundColor: '#3887fd',
  },
  resetBtn: {
    backgroundColor: '#eaeaea',
  },
  btnText: {
    fontWeight: 'bold',
    color: '#fff',
    fontSize: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
