// src/navigation/types.ts

// ---------- Core domain types ----------

/** Minimal Wardrobe item shape used throughout navigation & screens */
export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  isFavorite?: boolean;
  confidence?: number;
  aiRawCategory?: string;
  aiRawColor?: string;
  // Allow forward-compat fields without breaking TS
  [key: string]: any;
};

/** Feedback stored to improve suggestions; can be occasion-specific */
export type OutfitFeedback = {
  items: { id: string; category: string; color: string }[];
  liked: boolean;
  createdAt: Date | string;
  occasion?: string;
  weather?: string;
};

/** A single “learning” entry connected to an outfit */
export type OutfitHistoryEntry = {
  outfitIds: string[]; // stable ids for items in the outfit
  date: string;        // ISO string
  liked?: boolean;
  occasion?: string;
};

export type OutfitHistory = OutfitHistoryEntry[];

/** Persisted saved outfit (optionally tagged with occasion) */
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

// ---------- Navigation route param lists ----------

/**
 * Auth stack (shown when user is NOT signed in)
 */
export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: { presetEmail?: string } | undefined;
};

/**
 * Root stack (shown when user IS signed in)
 * NOTE: Do NOT put Login/Register/ForgotPassword here.
 */
export type RootStackParamList = {
  Home: undefined;

  /** Settings screen (header cog) */
  Settings: undefined;

  AddItem: undefined;
  Wardrobe: undefined;
  ProfileSetup: undefined;
  OutfitSuggestions: undefined;

  /**
   * Favorites can receive an optional onProUpgrade callback (sync or async)
   * so it can refresh state after a successful upgrade. Allows setParams().
   */
  Favorites: { onProUpgrade?: () => void | Promise<void> } | undefined;

  /** EditItem receives the full WardrobeItem you’re editing */
  EditItem: { item: WardrobeItem };

  WardrobeInsights: undefined;
  SavedOutfits: undefined;
  Onboarding: undefined;

  /**
   * Subscription accepts an optional callback that screens can pass in.
   * Example:
   *   navigation.navigate('Subscription', { onProUpgrade: refreshUser })
   */
  Subscription: { onProUpgrade?: () => void | Promise<void> } | undefined;

  CalendarPlanner: undefined;

  /** ✅ Budget tracker route (needed by App.tsx) */
  BudgetTracker: undefined;
};
