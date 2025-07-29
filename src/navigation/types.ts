// src/navigation/types.ts

// Main navigator routes
export type RootStackParamList = {
  Auth: undefined;
  Home: undefined;
  AddItem: undefined;
  Wardrobe: undefined;
  ProfileSetup: undefined;
  OutfitSuggestions: undefined;
  Favorites: undefined;
  EditItem: { item: any }; // You can replace `any` with a specific item type if you want
  WardrobeInsights: undefined;
  SavedOutfits: undefined;
  Onboarding: undefined;
  ForgotPassword: undefined;
  Register: undefined; // ✅ Add this line
  Subscription: undefined;
  CalendarPlanner: undefined;
};

// Wardrobe item structure
export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  isFavorite?: boolean;
};
