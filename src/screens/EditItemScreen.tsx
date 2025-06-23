import React, { useState } from 'react';
import { View, Text, TextInput, Button, StyleSheet, Alert } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';

type EditItemScreenProps = NativeStackScreenProps<RootStackParamList, 'EditItem'>;

export default function EditItemScreen({ route, navigation }: EditItemScreenProps) {
  const { item } = route.params;

  const [category, setCategory] = useState(item.category);
  const [color, setColor] = useState(item.color);

  const handleUpdate = async () => {
    try {
      const itemRef = doc(db, 'users', item.uid, 'wardrobe', item.id);
      await updateDoc(itemRef, {
        category,
        color,
      });
      Alert.alert('Success', 'Item updated successfully!');
      navigation.goBack();
    } catch (error) {
      console.error('Error updating item:', error);
      Alert.alert('Error', 'Failed to update item.');
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Edit Category:</Text>
      <TextInput
        style={styles.input}
        value={category}
        onChangeText={setCategory}
        placeholder="e.g. t-shirt, pants"
      />

      <Text style={styles.label}>Edit Color:</Text>
      <TextInput
        style={styles.input}
        value={color}
        onChangeText={setColor}
        placeholder="e.g. red, black"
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
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 4,
    marginBottom: 20,
  },
});
