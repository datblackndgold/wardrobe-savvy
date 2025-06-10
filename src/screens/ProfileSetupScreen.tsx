import React, { useEffect, useState } from 'react';
import { View, Text, Button, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { auth, db } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export default function ProfileSetupScreen() {
  const [skinTone, setSkinTone] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [loading, setLoading] = useState(true);

  const skinToneOptions = [
    'Fair', 'Light', 'Medium', 'Olive', 'Tan', 'Brown', 'Dark', 'Deep'
  ];

  const bodyTypeOptions = [
    'Ectomorph (Lean)',
    'Mesomorph (Muscular)',
    'Endomorph (Curvy)',
    'Athletic',
    'Petite',
    'Tall',
    'Plus Size',
    'Slim Thick',
    'Broad Shoulders',
    'Pear-Shaped',
    'Hourglass',
    'Rectangle',
    'Inverted Triangle'
  ];

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const docRef = doc(db, 'users', auth.currentUser!.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.skinTone) setSkinTone(data.skinTone);
          if (data.bodyType) setBodyType(data.bodyType);
        }
      } catch (err) {
        console.error('Error loading profile:', err);
        Alert.alert('Error loading profile');
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, []);

  const saveProfile = async () => {
    if (!skinTone || !bodyType) {
      Alert.alert('Please select both skin tone and body type');
      return;
    }

    try {
      await setDoc(doc(db, 'users', auth.currentUser!.uid), {
        skinTone,
        bodyType,
      }, { merge: true });

      Alert.alert('Profile saved!');
    } catch (err) {
      console.error('Error saving profile:', err);
      Alert.alert('Failed to save profile');
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#000" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Profile Setup</Text>

      <Text style={styles.label}>Skin Tone</Text>
      <View style={styles.pickerWrapper}>
        <Picker
          selectedValue={skinTone}
          onValueChange={(itemValue) => setSkinTone(itemValue)}
        >
          <Picker.Item label="Select Skin Tone" value="" />
          {skinToneOptions.map((tone) => (
            <Picker.Item key={tone} label={tone} value={tone} />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Body Type</Text>
      <View style={styles.pickerWrapper}>
        <Picker
          selectedValue={bodyType}
          onValueChange={(itemValue) => setBodyType(itemValue)}
        >
          <Picker.Item label="Select Body Type" value="" />
          {bodyTypeOptions.map((type) => (
            <Picker.Item key={type} label={type} value={type} />
          ))}
        </Picker>
      </View>

      <Button title="Save Profile" onPress={saveProfile} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, justifyContent: 'center' },
  header: { fontSize: 24, marginBottom: 20, textAlign: 'center' },
  label: { fontSize: 16, marginTop: 15 },
  pickerWrapper: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 5,
    marginBottom: 10,
    overflow: 'hidden'
  },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
