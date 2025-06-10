// src/components/OccasionSelector.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Picker } from '@react-native-picker/picker';

interface Props {
  occasion: string;
  setOccasion: (value: string) => void;
  weather: string;
  setWeather: (value: string) => void;
}

export default function OccasionSelector({ occasion, setOccasion, weather, setWeather }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Occasion</Text>
      <Picker selectedValue={occasion} onValueChange={setOccasion} style={styles.picker}>
        <Picker.Item label="Select Occasion" value="" />
        <Picker.Item label="Casual" value="casual" />
        <Picker.Item label="Formal" value="formal" />
        <Picker.Item label="Workout" value="workout" />
        <Picker.Item label="Beach" value="beach" />
        <Picker.Item label="Party" value="party" />
      </Picker>

      <Text style={styles.label}>Weather</Text>
      <Picker selectedValue={weather} onValueChange={setWeather} style={styles.picker}>
        <Picker.Item label="Select Weather" value="" />
        <Picker.Item label="Hot" value="hot" />
        <Picker.Item label="Cold" value="cold" />
        <Picker.Item label="Rainy" value="rainy" />
        <Picker.Item label="Mild" value="mild" />
      </Picker>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 20 },
  label: { fontWeight: 'bold', marginTop: 10 },
  picker: { height: 50, width: '100%' },
});
