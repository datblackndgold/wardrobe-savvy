// App.tsx (line 1)
import 'react-native-get-random-values';

/// <reference types="react-native-toast-message" />
import React, { useEffect, useState } from 'react';
import { Platform, View, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import app, { auth } from './src/firebase.ts'; // single Firebase instance (fail-loudly init)
import { onAuthStateChanged, type User } from 'firebase/auth';

import { AuthProvider } from './src/context/AuthContext.tsx';
import { GamificationProvider } from './src/context/GamificationContext.tsx';

// Screens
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
import SubscriptionScreen from './src/screens/SubscriptionScreen.tsx'; // ✅ Paywall
import CalendarOutfitPlannerScreen from './src/screens/CalendarOutfitPlannerScreen.tsx'; // ✅ Calendar

import type { RootStackParamList } from './src/navigation/types.ts';

// OPTIONAL: RevenueCat — guard so “Native module not found” never crashes builds
let Purchases: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Purchases = require('react-native-purchases').default;
} catch {
  Purchases = null;
}

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Gates the app on Firebase auth state:
 *  - shows Auth stack (Login flow) when signed out
 *  - shows main app stack when signed in
 */
function AuthGate() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u ?? null);
      setReady(true);
    });
    return unsub;
  }, []);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  // If signed out → show Auth stack (must include Login)
  if (!user) {
    return <AuthStack />;
  }

  // If signed in → main app
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="AddItem" component={AddItemScreen} />
      <Stack.Screen name="Wardrobe" component={WardrobeScreen} />
      <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
      <Stack.Screen name="OutfitSuggestions" component={OutfitSuggestionsScreen} />
      <Stack.Screen name="Favorites" component={FavoritesScreen} />
      <Stack.Screen name="EditItem" component={EditItemScreen} />
      <Stack.Screen name="WardrobeInsights" component={WardrobeInsightsScreen} />
      <Stack.Screen name="SavedOutfits" component={SavedOutfitsScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />

      {/* ✅ Calendar route used by HomeScreen: navigation.navigate('CalendarPlanner') */}
      <Stack.Screen
        name="CalendarPlanner"
        component={CalendarOutfitPlannerScreen}
        options={{ headerShown: false }}
      />

      {/* ✅ Paywall route */}
      <Stack.Screen
        name="Subscription"
        component={SubscriptionScreen}
        options={{
          title: 'Go Pro',
          presentation: 'modal', // iOS modal style; Android will push
          headerShown: false,    // the screen renders its own header
        }}
      />
    </Stack.Navigator>
  );
}

export default function App() {
  // ---- BOOT LOGS (remove later) ----
  useEffect(() => {
    const env = String(process.env.EXPO_PUBLIC_ENV || '').toLowerCase();
    // @ts-ignore
    console.log('[BOOT] EXPO_PUBLIC_ENV =', env);
    // @ts-ignore
    console.log('[BOOT] Firebase projectId =', app?.options?.projectId);
    console.log('[BOOT] currentUser at boot =', auth.currentUser?.uid || 'null');
  }, []);

  // ---- RevenueCat safe init (only on native + only if present) ----
  useEffect(() => {
    if (!Purchases || Platform.OS === 'web') return;

    const androidKey = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
    const iosKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;

    try {
      if (Platform.OS === 'android' && androidKey) {
        Purchases.configure({ apiKey: androidKey });
        console.log('[RevenueCat] Configured on Android');
      } else if (Platform.OS === 'ios' && iosKey) {
        Purchases.configure({ apiKey: iosKey });
        console.log('[RevenueCat] Configured on iOS');
      } else {
        console.log('[RevenueCat] Skipped (no API key or unsupported platform)');
      }
    } catch (e) {
      console.warn('[RevenueCat] configure() failed (safe-ignored):', e);
    }
  }, []);

  return (
    <AuthProvider>
      <GamificationProvider>
        <NavigationContainer>
          <AuthGate />
        </NavigationContainer>
      </GamificationProvider>
    </AuthProvider>
  );
}
