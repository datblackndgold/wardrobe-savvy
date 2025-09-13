// App.tsx
import "react-native-get-random-values";

/// <reference types="react-native-toast-message" />
import React, { useEffect, useState, useContext, useMemo } from "react";
import {
  Platform,
  View,
  ActivityIndicator,
  ColorSchemeName,
  useColorScheme,
  Text,
  TouchableOpacity,
} from "react-native";
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  Theme,
  createNavigationContainerRef,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import app, { auth } from "./src/firebase.ts";
import { onAuthStateChanged, type User } from "firebase/auth";

import { AuthProvider } from "./src/context/AuthContext.tsx";
import { GamificationProvider } from "./src/context/GamificationContext.tsx";
import { UserProvider } from "./src/context/UserContext.tsx";

import AuthStack from "./src/navigation/AuthStack.tsx";
import HomeScreen from "./src/screens/HomeScreen.tsx";
import AddItemScreen from "./src/screens/AddItemScreen.tsx";
import WardrobeScreen from "./src/screens/WardrobeScreen.tsx";
import ProfileSetupScreen from "./src/screens/ProfileSetupScreen.tsx";
import OutfitSuggestionsScreen from "./src/screens/OutfitSuggestionsScreen.tsx";
import FavoritesScreen from "./src/screens/FavoritesScreen.tsx";
import EditItemScreen from "./src/screens/EditItemScreen.tsx";
import WardrobeInsightsScreen from "./src/screens/WardrobeInsightsScreen.tsx";
import SavedOutfitsScreen from "./src/screens/SavedOutfitsScreen.tsx";
import ForgotPasswordScreen from "./src/screens/ForgotPasswordScreen.tsx";
import SubscriptionScreen from "./src/screens/SubscriptionScreen.tsx";
import CalendarOutfitPlannerScreen from "./src/screens/CalendarOutfitPlannerScreen.tsx";

import type { RootStackParamList } from "./src/navigation/types.ts";
import Constants from "expo-constants";

// ---- RevenueCat guarded import (safe on web)
let Purchases: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Purchases = require("react-native-purchases").default;
} catch {
  Purchases = null;
}

const Stack = createNativeStackNavigator<RootStackParamList>();

// ---- Tiny context to share "RevenueCat is configured" flag
type RCContextValue = { rcReady: boolean };
const RCContext = React.createContext<RCContextValue>({ rcReady: false });

// ---- Global navigation ref so non-screen helpers can navigate
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

// Build a theme that keeps white content background to avoid flashes
function getNavTheme(scheme: ColorSchemeName): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: "#FFFFFF", // ensures no black flash between transitions
    },
  };
}

/** Simple hook to know if current Firebase user is a guest */
function useIsGuest(user: User | null) {
  return useMemo(() => !!user?.isAnonymous, [user]);
}

/** Guard UI shown to guests on protected routes */
function RequireFullAccount({ user, children }: { user: User | null; children: React.ReactNode }) {
  const isGuest = useIsGuest(user);

  if (!user) {
    // Not signed in — let AuthStack handle it (we never render this guard unless user exists)
    return null;
  }

  if (!isGuest) {
    return <>{children}</>;
  }

  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: "#FFF", justifyContent: "center" }}>
      <Text style={{ fontSize: 24, fontWeight: "800", marginBottom: 10 }}>Upgrade required</Text>
      <Text style={{ color: "#555", marginBottom: 16 }}>
        You’re currently in Guest Mode. Create a free account to access this feature and keep your
        wardrobe synced across devices.
      </Text>
      <TouchableOpacity
        onPress={() => {
          if (navigationRef.isReady()) {
            navigationRef.navigate("ProfileSetup");
          }
        }}
        style={{ backgroundColor: "#111", padding: 14, borderRadius: 10 }}
      >
        <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Upgrade Account</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Guarded wrappers for protected screens */
function SubscriptionGuardedScreen({ currentUser }: { currentUser: User | null }) {
  return (
    <RequireFullAccount user={currentUser}>
      <SubscriptionScreen />
    </RequireFullAccount>
  );
}

function SavedOutfitsGuardedScreen({ currentUser }: { currentUser: User | null }) {
  return (
    <RequireFullAccount user={currentUser}>
      <SavedOutfitsScreen />
    </RequireFullAccount>
  );
}

function AuthGate() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const { rcReady } = useContext(RCContext);
  const scheme = useColorScheme();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u ?? null);
      setReady(true);
    });
    return unsub;
  }, []);

  // Sync Firebase user with RevenueCat (only after RC configured)
  useEffect(() => {
    if (!Purchases || !rcReady) return;
    (async () => {
      try {
        if (user?.uid) {
          await Purchases.logIn(user.uid);
          console.log("[RevenueCat] logIn with uid:", user.uid);
        } else {
          await Purchases.logOut();
          console.log("[RevenueCat] logOut (no user)");
        }
      } catch (e) {
        console.warn("[RevenueCat] logIn/logOut error:", e);
      }
    })();
  }, [user, rcReady]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FFF",
        }}
      >
        <ActivityIndicator size="large" />
        {/* Keep StatusBar visible during splash */}
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      </View>
    );
  }

  if (!user) {
    // Auth flow is headerless
    return <AuthStack />;
  }

  // Main app stack — HEADERS ON by default (fixes "headers behind status bar")
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: true, // <— critical: let native-stack handle safe area
        animation: "fade",
        // Native-stack StatusBar options (iOS 13+); Expo fallback still below in App()
        statusBarStyle: scheme === "dark" ? "light" : "dark",
        statusBarTranslucent: false,
        headerStyle: { backgroundColor: "#FFFFFF" },
        headerTintColor: "#111111",
        contentStyle: { backgroundColor: "#FFFFFF" }, // no flash in content
      }}
    >
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="AddItem" component={AddItemScreen} />
      <Stack.Screen name="Wardrobe" component={WardrobeScreen} />
      <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
      <Stack.Screen name="OutfitSuggestions" component={OutfitSuggestionsScreen} />
      <Stack.Screen name="Favorites" component={FavoritesScreen} />
      <Stack.Screen name="EditItem" component={EditItemScreen} />
      <Stack.Screen name="WardrobeInsights" component={WardrobeInsightsScreen} />

      {/* Guarded routes (guest → upgrade prompt) */}
      <Stack.Screen
        name="SavedOutfits"
        // Use an inline component so we can pass current user to the guard
        children={() => <SavedOutfitsGuardedScreen currentUser={user} />}
      />

      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />

      {/* Calendar planner and Subscription: keep full-bleed, but Subscription is guarded */}
      <Stack.Screen
        name="CalendarPlanner"
        component={CalendarOutfitPlannerScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="Subscription"
        options={{ headerShown: false, presentation: "modal" }}
      >
        {() => <SubscriptionGuardedScreen currentUser={user} />}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

export default function App() {
  const [rcReady, setRcReady] = useState(false);
  const colorScheme = useColorScheme();

  // Boot logs (safe to remove later)
  useEffect(() => {
    const env = String(process.env.EXPO_PUBLIC_ENV || "").toLowerCase();
    // @ts-ignore
    console.log("[BOOT] EXPO_PUBLIC_ENV =", env);
    // @ts-ignore
    console.log("[BOOT] Firebase projectId =", app?.options?.projectId);
    console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
  }, []);

  // Configure RevenueCat on app start (env-first, extra fallback)
  useEffect(() => {
    if (!Purchases || Platform.OS === "web") return;

    const ANDROID_ENV = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
    const IOS_ENV = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;

    const extra: any = Constants?.expoConfig?.extra ?? {};
    const ANDROID_EXTRA = extra?.REVENUECAT_ANDROID_API_KEY;
    const IOS_EXTRA = extra?.REVENUECAT_IOS_API_KEY;

    const androidKey = ANDROID_ENV || ANDROID_EXTRA || "";
    const iosKey = IOS_ENV || IOS_EXTRA || "";

    (async () => {
      try {
        Purchases.setDebugLogsEnabled(true);

        if (Platform.OS === "android") {
          console.log("[RC] Android key:", androidKey);
          if (!androidKey) throw new Error("Missing Android RC key");
          if (!androidKey.startsWith("goog_")) {
            console.warn("[RC] Android key does not start with goog_. Check .env/EAS.");
          }
          Purchases.configure({ apiKey: androidKey });
          console.log("[RevenueCat] Configured on Android");
        } else if (Platform.OS === "ios") {
          console.log("[RC] iOS key:", iosKey);
          if (!iosKey) throw new Error("Missing iOS RC key");
          if (!iosKey.startsWith("appl_")) {
            console.warn("[RC] iOS key does not start with appl_. Check .env/EAS.");
          }
          Purchases.configure({ apiKey: iosKey });
          console.log("[RevenueCat] Configured on iOS");
        } else {
          console.warn("[RevenueCat] Skipped (unsupported platform)");
        }

        // Health check so we know SDK is alive before allowing logIn/logOut
        await Purchases.getOfferings();
        setRcReady(true);
      } catch (e) {
        console.warn("[RevenueCat] configure() failed:", e);
        setRcReady(false);
      }
    })();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Global StatusBar follows system; Android not translucent */}
        <StatusBar
          style={colorScheme === "dark" ? "light" : "dark"}
          translucent={false}
          animated
        />
        <RCContext.Provider value={{ rcReady }}>
          <AuthProvider>
            <GamificationProvider>
              <UserProvider>
                <NavigationContainer ref={navigationRef} theme={getNavTheme(colorScheme)}>
                  <AuthGate />
                </NavigationContainer>
              </UserProvider>
            </GamificationProvider>
          </AuthProvider>
        </RCContext.Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
