import React from 'react';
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

import { RootStackParamList } from './src/navigation/types.ts';

// ✅ Import your wrapper instead of the Toast component directly
import ToastWrapper from './src/components/ToastWrapper.tsx';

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
        </>
      )}
    </Stack.Navigator>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <GamificationProvider>
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
        {/* ✅ Use your wrapper as a React component */}
        <ToastWrapper position="top" />
      </GamificationProvider>
    </AuthProvider>
  );
}
