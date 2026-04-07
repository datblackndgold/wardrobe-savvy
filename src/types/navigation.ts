// src/navigation/types.ts

// Navigation routes for your stack
export type RootStackParamList = {
  Auth: undefined;
  Home: undefined;
  AddItem: undefined;
  Wardrobe: undefined;
  ProfileSetup: undefined;
  OutfitSuggestions: undefined;
  Favorites: undefined;
  EditItem: { item: WardrobeItem }; // strongly typed
  WardrobeInsights: undefined;
  SavedOutfits: undefined;
  CalendarPlanner: undefined; // ← add if using CalendarOutfitPlannerScreen
  Subscription: { onProUpgrade?: () => void } | undefined;
  ForgotPassword: undefined;
};

// Core wardrobe item type
export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  isFavorite?: boolean;
};
