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
  EditItem: { item: WardrobeItem }; // Now typed!
  WardrobeInsights: undefined;
  SavedOutfits: undefined;
  Onboarding: undefined;
  ForgotPassword: undefined;
  Register: undefined;
  Subscription: { onProUpgrade?: () => void } | undefined; // Support Pro callback
  CalendarPlanner: undefined;
};

// Core wardrobe item structure
export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  isFavorite?: boolean;
  confidence?: number;
  aiRawCategory?: string;
  aiRawColor?: string;
  [key: string]: any; // For any extra fields (safe for extension)
};

// Outfit feedback for AI learning per occasion
export type OutfitFeedback = {
  items: { id: string; category: string; color: string }[];
  liked: boolean;
  createdAt: Date | string;
  occasion?: string; // Occasion-specific feedback
  weather?: string;
};

// For user learning history (occasion now included!)
export type OutfitHistoryEntry = {
  outfitIds: string[]; // sorted ids
  date: string; // ISO
  liked?: boolean;
  occasion?: string;
};

// List of outfit history
export type OutfitHistory = OutfitHistoryEntry[];

// For saved outfits (optional: tag with occasion)
export type SavedOutfit = {
  id: string;
  items: {
    id: string;
    category: string;
    color: string;
    imageUrl: string;
    confidence?: number;
    score?: number;
  }[];
  createdAt: Date | string;
  averageConfidence?: number;
  occasion?: string;
};
