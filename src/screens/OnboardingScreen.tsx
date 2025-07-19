import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import AsyncStorageModule from '@react-native-async-storage/async-storage';
// @ts-ignore
const AsyncStorage = AsyncStorageModule.default ?? AsyncStorageModule;
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types.ts';

type OnboardingScreenProps = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Onboarding'>;
};

export default function OnboardingScreen({ navigation }: OnboardingScreenProps) {
  const handleGetStarted = async () => {
    await AsyncStorage.setItem('onboardingDone', 'true');
    navigation.replace('Home');
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />

      <Image
        source={require('../assets/logo.png')} // Replace with your logo if different
        style={styles.logo}
      />

      <Text style={styles.title}>👋 Welcome to Wardrobe Savvy</Text>
      <Text style={styles.subtitle}>
        Your smart closet assistant, powered by AI.
      </Text>

      <View style={styles.stepsContainer}>
        <Text style={styles.step}>➊ Snap photos of your wardrobe</Text>
        <Text style={styles.step}>➋ Get personalized outfit suggestions</Text>
        <Text style={styles.step}>➌ Save favorites and plan your looks</Text>
      </View>

      <Text style={styles.tip}>
        Pro tip: You can update your profile and wardrobe anytime!
      </Text>

      <TouchableOpacity style={styles.button} onPress={handleGetStarted}>
        <Text style={styles.buttonText}>Get Started</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: 140,
    height: 140,
    resizeMode: 'contain',
    marginBottom: 28,
  },
  title: {
    fontSize: 26,
    fontWeight: 'bold',
    marginBottom: 6,
    textAlign: 'center',
    color: '#222',
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
    marginBottom: 24,
    textAlign: 'center',
  },
  stepsContainer: {
    width: '100%',
    marginBottom: 20,
  },
  step: {
    fontSize: 16,
    marginBottom: 10,
    color: '#333',
    textAlign: 'left',
  },
  tip: {
    fontSize: 14,
    fontStyle: 'italic',
    color: '#888',
    marginBottom: 32,
    textAlign: 'center',
  },
  button: {
    backgroundColor: '#3887fd',
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 10,
    elevation: 2,
    minWidth: '80%',
  },
  buttonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    textAlign: 'center',
  },
});
