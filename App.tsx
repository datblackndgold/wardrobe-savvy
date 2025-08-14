/// <reference types="react-native-toast-message" />
import 'react-native-gesture-handler';

import React, { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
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

// ✅ RevenueCat wrapper (safe, idempotent)
import {
  configurePurchases,
  getCustomerInfo,
  addCustomerInfoUpdateListener,
} from './src/utils/purchases.ts';
import type { CustomerInfo } from 'react-native-purchases';

/** Brand-aware nav theme (no explicit Theme type needed) */
const AppTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: '#3A86FF',
    background: '#FFFFFF',
    card: '#FFFFFF',
    text: '#1A1D21',
    border: '#E5E7EB',
    notification: Platform.OS === 'ios' ? '#0E1420' : '#111827',
  },
};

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

function RevenueCatBootstrapper() {
  const configuredRef = useRef(false);
  const { user } = useAuth();

  // Configure once on cold start (anonymous)
  useEffect(() => {
    if (configuredRef.current) return;
    configuredRef.current = true;

    configurePurchases(null);

    (async () => {
      try {
        const info = await getCustomerInfo();
        const hasPro =
          !!info?.entitlements?.active?.Pro ||
          !!info?.entitlements?.active?.premium ||
          !!info?.entitlements?.active?.Premium;
        console.log('[RC] initial entitlement →', hasPro ? 'ACTIVE' : 'INACTIVE');
      } catch (e) {
        console.warn('[RC] getCustomerInfo (initial) failed:', e);
      }
    })();
  }, []);

  // Identify with UID whenever auth changes
  useEffect(() => {
    const uid = user?.uid ?? null;
    configurePurchases(uid);
  }, [user?.uid]);

  // Listen for entitlement changes
  useEffect(() => {
    const remove = addCustomerInfoUpdateListener((info: CustomerInfo) => {
      const hasPro =
        !!info?.entitlements?.active?.Pro ||
        !!info?.entitlements?.active?.premium ||
        !!info?.entitlements?.active?.Premium;
      console.log('[RC] entitlement update →', hasPro ? 'ACTIVE' : 'INACTIVE');
      // If using a store/context for isPro, update it here.
    });

    return () => {
      try {
        remove && remove();
      } catch {}
    };
  }, []);

  return null;
}

export default function App() {
  const theme = useMemo(() => AppTheme, []);

  return (
    <AuthProvider>
      <GamificationProvider>
        <NavigationContainer theme={theme}>
          <RevenueCatBootstrapper />
          <RootNavigator />
        </NavigationContainer>
        <ToastWrapper position="top" />
      </GamificationProvider>
    </AuthProvider>
  );
}
