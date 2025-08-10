/// <reference types="react-native-toast-message" />

import React, { useEffect, useRef } from 'react';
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

// ✅ RevenueCat wrapper (safe, idempotent)
import {
  configurePurchases,
  getCustomerInfo,
  addCustomerInfoUpdateListener,
} from './src/utils/purchases.ts';
import type { CustomerInfo } from 'react-native-purchases';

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
  const configuredRef = useRef(false);

  useEffect(() => {
    if (configuredRef.current) return;
    configuredRef.current = true;

    // 1) Configure RevenueCat once (anonymous; you can logIn later after auth if desired)
    configurePurchases(null);

    // 2) Log current entitlements on cold start (optional)
    (async () => {
      try {
        const info = await getCustomerInfo();
        const hasPro =
          !!info?.entitlements?.active?.Pro ||
          !!info?.entitlements?.active?.premium ||
          !!info?.entitlements?.active?.Premium;
        console.log('[RC] initial entitlement →', hasPro ? 'ACTIVE' : 'INACTIVE');
      } catch (e) {
        console.warn('[RC] getCustomerInfo failed:', e);
      }
    })();

    // 3) Listen for entitlement changes (unlocked/renewed/restored)
    const removeListener = addCustomerInfoUpdateListener((info: CustomerInfo) => {
      const hasPro =
        !!info?.entitlements?.active?.Pro ||
        !!info?.entitlements?.active?.premium ||
        !!info?.entitlements?.active?.Premium;
      console.log('[RC] entitlement update →', hasPro ? 'ACTIVE' : 'INACTIVE');
      // If you store "isPro" in context/Redux, update it here.
    });

    return () => {
      try {
        removeListener && removeListener();
      } catch {}
    };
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
