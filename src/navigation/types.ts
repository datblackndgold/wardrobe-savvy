// src/navigation/types.ts
import type { WardrobeItem } from "../types/types";

// ---------- Navigation route param lists ----------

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
  Profile: undefined; // ⬅️ NEW

  /** Style preferences onboarding */
  ProfileSetup: undefined;

  OutfitSuggestions: undefined;

  /**
   * Favorites can receive an optional onProUpgrade callback (sync or async)
   * so it can refresh state after a successful upgrade. Allows setParams().
   */
  Favorites:
    | { onProUpgrade?: () => void | Promise<void> }
    | undefined;

  /** EditItem receives the full WardrobeItem you’re editing */
  EditItem: { item: WardrobeItem };

  WardrobeInsights: undefined;
  SavedOutfits: undefined;

  /**
   * Subscription accepts an optional callback that screens can pass in.
   * Example:
   *   navigation.navigate('Subscription', { onProUpgrade: refreshUser })
   */
  Subscription:
    | { onProUpgrade?: () => void | Promise<void> }
    | undefined;

  /**
   * ✅ Paywall is an alias route some legacy/SDK code calls via `navigation.replace('Paywall')`.
   * Map it to the same component as Subscription in your navigator.
   */
  Paywall:
    | { onProUpgrade?: () => void | Promise<void> }
    | undefined;

  /** Calendar planner route */
  CalendarPlanner: undefined;

  /** ✅ Budget tracker route (used in App.tsx) */
  BudgetTracker: undefined;
};

// Re-export for convenient imports elsewhere if you want
export type { WardrobeItem } from "../types/types";
