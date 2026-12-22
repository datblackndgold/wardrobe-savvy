// src/navigation/types.ts
import type { WardrobeItem } from "../types/types.ts";
import type { TryOnTransform } from "../utils/tryOn/saveTryOn.ts";

/**
 * ---------- Try-On + Calendar preset types ----------
 * These are used for navigation params (NOT Firestore types).
 */
export type CalendarPreset = {
  mood?: string | null;
  note?: string | null;
  tryOnCompositeUrl?: string | null;
  items: WardrobeItem[];
};

/**
 * Auth stack (shown when user is NOT signed in)
 * NOTE: Keep ForgotPassword here (NOT in Root stack).
 */
export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: { presetEmail?: string } | undefined;
};

/**
 * Root stack (shown when user IS signed in)
 * Do NOT put Login/Register/ForgotPassword here.
 */
export type RootStackParamList = {
  // Main app
  Home: undefined;

  /** Settings screen (header cog) */
  Settings: undefined;

  AddItem: undefined;
  Wardrobe: undefined;

  /** Progress: Level, XP, Badges */
  Profile: undefined;

  /** Style preferences onboarding */
  ProfileSetup: undefined;

  OutfitSuggestions: { seedItemIds?: string[]; reason?: "unused" | "weather"; allowedItemIds?: string[]; collectionName?: string } | undefined;
  WearDiary: { itemIds?: string[] } | undefined;
  WardrobeCare: { itemId?: string } | undefined;
  Collections: { kind?: "capsule" | "trip"; editId?: string; itemIds?: string[] } | undefined;
  CollectionDetail: { collectionId: string };
  ShoppingList: undefined;
  WardrobeExport: undefined;
  BulkImport: undefined;

  /**
   * Favorites can receive an optional onProUpgrade callback (sync or async)
   * so it can refresh state after a successful upgrade. Allows setParams().
   */
  Favorites: { onProUpgrade?: () => void | Promise<void> } | undefined;

  /** EditItem receives the full WardrobeItem you’re editing */
  EditItem: { item: WardrobeItem };

  WardrobeInsights: undefined;
  SavedOutfits: undefined;

  /**
   * Subscription accepts an optional callback that screens can pass in.
   * Example:
   *   navigation.navigate('Subscription', { onProUpgrade: refreshUser })
   */
  Subscription: { onProUpgrade?: () => void | Promise<void> } | undefined;

  /**
   * ✅ Paywall is an alias route some legacy/SDK code calls via `navigation.replace('Paywall')`.
   * Map it to the same component as Subscription in your navigator.
   */
  Paywall: { onProUpgrade?: () => void | Promise<void> } | undefined;

  /**
   * Calendar planner route
   * ✅ Updated: can optionally receive a preset outfit from Try-On / Suggestions / SavedOutfits
   */
  CalendarPlanner: { preset?: CalendarPreset } | undefined;

  /** ✅ Budget tracker route (used in App.tsx) */
  BudgetTracker: undefined;

  /** ✅ Virtual Try-On */
  VirtualTryOn: undefined;

  /** ✅ NEW: Try-On history + detail */
  TryOnHistory: undefined;
  TryOnDetail: { tryOnId: string };
};

// Re-export for convenience (so other files can import from navigation/types.ts)
export type { WardrobeItem, TryOnTransform };
