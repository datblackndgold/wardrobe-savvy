import React from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';

type HomeScreenNav = NativeStackNavigationProp<RootStackParamList, 'Home'>;

export default function HomeScreen() {
  const navigation = useNavigation<HomeScreenNav>();

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error: any) {
      alert(error.message);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Welcome to Wardrobe Savvy</Text>
      <Button title="Add New Item" onPress={() => navigation.navigate('AddItem')} />
      <Button title="View Wardrobe" onPress={() => navigation.navigate('Wardrobe')} />
      <Button title="Suggested Outfits" onPress={() => navigation.navigate('OutfitSuggestions')} />
      <Button title="Profile Setup" onPress={() => navigation.navigate('ProfileSetup')} />
       <Button title="Favorites" onPress={() => navigation.navigate('Favorites' as never)} />
      <Button title="Logout" onPress={handleLogout} color="red" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  header: { fontSize: 24, marginBottom: 20, textAlign: 'center' },
});
