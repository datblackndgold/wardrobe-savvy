// App.tsx

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { GamificationProvider } from './src/context/GamificationContext';
import AuthStack from './src/navigation/AuthStack';

import HomeScreen from './src/screens/HomeScreen';
import AddItemScreen from './src/screens/AddItemScreen';
import WardrobeScreen from './src/screens/WardrobeScreen';
import ProfileSetupScreen from './src/screens/ProfileSetupScreen';
import OutfitSuggestionsScreen from './src/screens/OutfitSuggestionsScreen';
import FavoritesScreen from './src/screens/FavoritesScreen';
import EditItemScreen from './src/screens/EditItemScreen';
import WardrobeInsightsScreen from './src/screens/WardrobeInsightsScreen';
import SavedOutfitsScreen from './src/screens/SavedOutfitsScreen';

import { RootStackParamList } from './src/navigation/types';

const Stack = createNativeStackNavigator<RootStackParamList>();

function RootNavigator() {
  const { user } = useAuth();

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!user ? (
        <Stack.Screen name="Auth" component={AuthStack} />
      ) : (
        <>
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="AddItem" component={AddItemScreen} />
          <Stack.Screen name="Wardrobe" component={WardrobeScreen} />
          <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
          <Stack.Screen
            name="OutfitSuggestions"
            component={OutfitSuggestionsScreen}
          />
          <Stack.Screen name="Favorites" component={FavoritesScreen} />
          <Stack.Screen name="EditItem" component={EditItemScreen} />
          <Stack.Screen
            name="WardrobeInsights"
            component={WardrobeInsightsScreen}
          />
          <Stack.Screen name="SavedOutfits" component={SavedOutfitsScreen} />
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
      </GamificationProvider>
    </AuthProvider>
  );
}
