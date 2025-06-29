// src/screens/EditItemScreen.tsx

import React, { useState } from 'react';
import { View, Text, TextInput, Button, StyleSheet, Alert } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';  // adjust path if needed
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';

type Props = NativeStackScreenProps<RootStackParamList, 'EditItem'>;

export default function EditItemScreen({ route, navigation }: Props) {
  // the `item` param comes from the navigator
  const { item } = route.params;
  const [category, setCategory] = useState(item.category);
  const [color, setColor] = useState(item.color);

  const handleUpdate = async () => {
    if (!category || !color) {
      Alert.alert('Missing Info', 'Please enter both a category and a color.');
      return;
    }

    try {
      // We assume your `clothes` collection is at top level
      const itemRef = doc(db, 'clothes', item.id);
      await updateDoc(itemRef, { category, color });
      Alert.alert('Success', 'Item updated!');
      navigation.goBack();
    } catch (err: any) {
      console.error('Error updating item:', err);
      Alert.alert('Update failed', err.message);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Edit Category</Text>
      <TextInput
        style={styles.input}
        value={category}
        onChangeText={setCategory}
        placeholder="e.g. T-Shirt"
      />

      <Text style={styles.label}>Edit Color</Text>
      <TextInput
        style={styles.input}
        value={color}
        onChangeText={setColor}
        placeholder="e.g. Navy"
      />

      <Button title="Save Changes" onPress={handleUpdate} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    backgroundColor: '#fff',
  },
  label: {
    fontSize: 16,
    marginTop: 12,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 16,
  },
});
