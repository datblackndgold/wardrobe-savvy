/// <reference types="react-native-toast-message" />

import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import Purchases from 'react-native-purchases';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { AuthProvider, useAuth } from './src/context/AuthContext.tsx';
import { GamificationProvider } from './src/context/GamificationContext.tsx';

import AuthStack from './src/navigation/AuthStack.tsx';
import HomeScreen from './src/screens/HomeScreen.tsx';
import AddItemScreen from './src/screens/AddItemScreen.tsx';
import WardrobeScreen from './src/screens/WardrobeScreen.tsx';
import ProfileSetupScreen from './src/screens/ProfileSetupScreen.tsx';
import OutfitSuggestionsScreen from './src/screens/OutfitSuggestionsScreen.tsx';
import FavoritesScreen from './src/screens/FavoritesScreen.tsx';
import EditItemScreen from './src/screens/EditItemScreen.tsx';
import WardrobeInsightsScreen from './src/screens/WardrobeInsightsScreen.tsx';
import SavedOutfitsScreen from './src/screens/SavedOutfitsScreen.tsx';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen.tsx';
import CalendarOutfitPlannerScreen from './src/screens/CalendarOutfitPlannerScreen.tsx';
import SubscriptionScreen from './src/screens/SubscriptionScreen.tsx';

import { RootStackParamList } from './src/navigation/types.ts';
import ToastWrapper from './src/components/ToastWrapper.tsx';

// Load RevenueCat API keys from .env
const iosAPIKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const androidAPIKey = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;

const Stack = createNativeStackNavigator<RootStackParamList>();

function RootNavigator() {
  const { user } = useAuth();

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!user ? (
        <>
          <Stack.Screen name="Auth" component={AuthStack} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        </>
      ) : (
        <>
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="AddItem" component={AddItemScreen} />
          <Stack.Screen name="Wardrobe" component={WardrobeScreen} />
          <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
          <Stack.Screen name="OutfitSuggestions" component={OutfitSuggestionsScreen} />
          <Stack.Screen name="Favorites" component={FavoritesScreen} />
          <Stack.Screen name="EditItem" component={EditItemScreen} />
          <Stack.Screen name="WardrobeInsights" component={WardrobeInsightsScreen} />
          <Stack.Screen name="SavedOutfits" component={SavedOutfitsScreen} />
          <Stack.Screen name="CalendarPlanner" component={CalendarOutfitPlannerScreen} />
          <Stack.Screen name="Subscription" component={SubscriptionScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}

export default function App() {
  useEffect(() => {
    // RevenueCat initialization and debug logging
    console.log('--- RevenueCat Initialization ---');
    console.log('RC iOS API Key:', iosAPIKey);
    console.log('RC Android API Key:', androidAPIKey);

    // @ts-ignore - log level not always available depending on SDK
    Purchases.setLogLevel?.(Purchases.LOG_LEVEL?.VERBOSE ?? 4);

    if (Platform.OS === 'ios') {
      if (iosAPIKey) {
        // @ts-ignore - configure expects { apiKey: string }
        Purchases.configure({ apiKey: iosAPIKey });
        console.log('Purchases.configure() called for iOS');
      } else {
        console.warn('Missing iOS RevenueCat API Key!');
      }
    } else if (Platform.OS === 'android') {
      if (androidAPIKey) {
        // @ts-ignore - configure expects { apiKey: string }
        Purchases.configure({ apiKey: androidAPIKey });
        console.log('Purchases.configure() called for Android');
      } else {
        console.warn('Missing Android RevenueCat API Key!');
      }
    }
  }, []);

  return (
    <AuthProvider>
      <GamificationProvider>
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
        <ToastWrapper position="top" />
      </GamificationProvider>
    </AuthProvider>
  );
}
