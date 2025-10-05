// App.tsx

// ⚠️ Side-effect imports MUST be first (SDK 54 / RN 0.81 / Reanimated v4)
import "react-native-gesture-handler";
import "react-native-reanimated";
import "react-native-get-random-values";

/// <reference types="react-native-toast-message" />
import React, { useEffect, useState, useContext, useMemo, useRef, useCallback } from "react";
import {
  Platform,
  View,
  ActivityIndicator,
  ColorSchemeName,
  useColorScheme,
  Text,
  TouchableOpacity,
  AppState,
  AppStateStatus,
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

import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import * as Font from "expo-font"; // ✅ ensure expo-font is initialized
WebBrowser.maybeCompleteAuthSession(); // ✅ Needed for Google OAuth redirect handling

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
// ❌ ForgotPasswordScreen belongs only in AuthStack
import SubscriptionScreen from "./src/screens/SubscriptionScreen.tsx";
import CalendarOutfitPlannerScreen from "./src/screens/CalendarOutfitPlannerScreen.tsx";
import SettingsScreen from "./src/screens/SettingsScreen.tsx";

import { SnackbarProvider } from "./src/components/SnackbarProvider.tsx";
import { AppErrorBoundary } from "./src/components/AppErrorBoundary.tsx"; // ✅ global safety net

import type { RootStackParamList } from "./src/navigation/types.ts";
import Constants from "expo-constants";

// ✅ Remember-Me helpers
import { getRememberMe } from "./src/utils/rememberMe.ts";

let Purchases: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Purchases = require("react-native-purchases").default;
} catch {
  Purchases = null;
}

const Stack = createNativeStackNavigator<RootStackParamList>();

type RCContextValue = { rcReady: boolean };
const RCContext = React.createContext<RCContextValue>({ rcReady: false });

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Optional: deep-linking config (helps OAuth + future links) */
const linking = {
  // Your scheme should be set in app config (e.g., app.config.js -> expo.scheme = "wardrobesavvy")
  prefixes: [Linking.createURL("/"), "wardrobesavvy://"],
  // You can add explicit screen mappings here if needed.
};

function getNavTheme(scheme: ColorSchemeName): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: { ...base.colors, background: "#FFFFFF" },
  };
}

function useIsGuest(user: User | null) {
  return useMemo(() => !!user?.isAnonymous, [user]);
}

function RequireFullAccount({
  user,
  children,
}: {
  user: User | null;
  children: React.ReactNode;
}) {
  // ✅ Hook at the top (never conditional)
  const isGuest = useIsGuest(user);

  if (!user) {
    // Render a small loader instead of returning null to keep trees predictable
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF" }}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!isGuest) return <>{children}</>;

  return (
    <View
      style={{
        flex: 1,
        padding: 20,
        backgroundColor: "#FFF",
        justifyContent: "center",
      }}
    >
      <TouchableOpacity
        onPress={() => {
          if (navigationRef.isReady()) navigationRef.goBack();
        }}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={{ position: "absolute", top: 20, left: 20, padding: 8 }}
      >
        <Text style={{ color: "#3887fd", fontSize: 16 }}>← Back</Text>
      </TouchableOpacity>

      <Text style={{ fontSize: 24, fontWeight: "800", marginBottom: 10 }}>
        Upgrade required
      </Text>
      <Text style={{ color: "#555", marginBottom: 16 }}>
        You’re currently in Guest Mode. Create a free account to access this
        feature and keep your wardrobe synced across devices.
      </Text>
      <TouchableOpacity
        onPress={() => {
          if (navigationRef.isReady()) navigationRef.navigate("ProfileSetup");
        }}
        style={{ backgroundColor: "#111", padding: 14, borderRadius: 10 }}
      >
        <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>
          Upgrade Account
        </Text>
      </TouchableOpacity>
    </View>
  );
}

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

/**
 * ✅ EphemeralSessionGuard
 * - On COLD START: if Remember Me is OFF and a user exists, sign out immediately.
 * - On APPSTATE CHANGE: when app goes background and Remember Me is OFF, sign out.
 * Mount once anywhere inside the app tree.
 */
function EphemeralSessionGuard() {
  const appState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const pref = await getRememberMe();
        if (!pref && auth.currentUser) {
          await auth.signOut();
        }
      } catch {
        // no-op
      }
    })();

    const sub = AppState.addEventListener("change", async (next) => {
      if (!mounted) return;

      // When transitioning from active/foreground -> inactive/background
      if (appState.current.match(/active|foreground/) && next.match(/inactive|background/)) {
        try {
          const pref = await getRememberMe();
          if (!pref && auth.currentUser) {
            await auth.signOut();
          }
        } catch {
          // no-op
        }
      }
      appState.current = next;
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return null;
}

/** AuthGate waits for Firebase rehydrate and wires RevenueCat user binding */
function AuthGate() {
  // ✅ Hooks declared at top level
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

  // ✅ Conditional rendering AFTER hooks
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
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      </View>
    );
  }

  if (!user) {
    // Not signed in: show auth flow
    return <AuthStack />;
  }

  // Wrappers as stable callbacks (no hooks inside)
  const SavedOutfitsWrapper = useCallback(() => <SavedOutfitsGuardedScreen currentUser={user} />, [user]);
  const SubscriptionWrapper = useCallback(() => <SubscriptionGuardedScreen currentUser={user} />, [user]);

  return (
    <>
      {/* ✅ Mounted here so it runs only when signed in is possible */}
      <EphemeralSessionGuard />
      <Stack.Navigator
        screenOptions={{
          headerShown: true,
          animation: "fade",
          statusBarStyle: scheme === "dark" ? "light" : "dark",
          statusBarTranslucent: false,
          headerStyle: { backgroundColor: "#FFFFFF" },
          headerTintColor: "#111111",
          contentStyle: { backgroundColor: "#FFFFFF" },
        }}
      >
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="AddItem" component={AddItemScreen} />
        <Stack.Screen name="Wardrobe" component={WardrobeScreen} />
        <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
        <Stack.Screen name="OutfitSuggestions" component={OutfitSuggestionsScreen} />
        <Stack.Screen name="Favorites" component={FavoritesScreen} />
        <Stack.Screen name="EditItem" component={EditItemScreen} />
        <Stack.Screen name="WardrobeInsights" component={WardrobeInsightsScreen} />
        <Stack.Screen name="SavedOutfits" component={SavedOutfitsWrapper} />
        {/* ❌ ForgotPassword removed from signed-in stack */}
        <Stack.Screen
          name="CalendarPlanner"
          component={CalendarOutfitPlannerScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Subscription"
          component={SubscriptionWrapper}
          options={{ headerShown: false, presentation: "modal" }}
        />
      </Stack.Navigator>
    </>
  );
}

export default function App() {
  // ✅ Hooks at top
  const [rcReady, setRcReady] = useState(false);
  const colorScheme = useColorScheme();

  // ✅ Light-weight font initialization (satisfies expo-font + vector-icons expectation)
  useEffect(() => {
    // No custom families needed here; this simply ensures the font module is initialized.
    Font.loadAsync({});
  }, []);

  useEffect(() => {
    const env = String(process.env.EXPO_PUBLIC_ENV || "").toLowerCase();
    // @ts-ignore
    console.log("[BOOT] EXPO_PUBLIC_ENV =", env);
    // @ts-ignore
    console.log("[BOOT] Firebase projectId =", app?.options?.projectId);
    console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
  }, []);

  useEffect(() => {
    if (!Purchases || Platform.OS === "web") return;

    const ANDROID_ENV = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
    const IOS_ENV = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;

    const extra: any = (Constants as any)?.expoConfig?.extra ?? {};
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
        <StatusBar
          style={colorScheme === "dark" ? "light" : "dark"}
          translucent={false}
          animated
        />
        <RCContext.Provider value={{ rcReady }}>
          <AuthProvider>
            <GamificationProvider>
              <UserProvider>
                <SnackbarProvider>
                  {/* ✅ Global safety net so unexpected errors don't blank the app */}
                  <AppErrorBoundary>
                    <NavigationContainer
                      ref={navigationRef}
                      theme={getNavTheme(colorScheme)}
                      linking={linking} // ✅ helps OAuth redirect + future deep links
                    >
                      <AuthGate />
                    </NavigationContainer>
                  </AppErrorBoundary>
                </SnackbarProvider>
              </UserProvider>
            </GamificationProvider>
          </AuthProvider>
        </RCContext.Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
