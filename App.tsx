// App.tsx

// ⚠️ Side-effect imports MUST be first (SDK 54 / RN 0.81 / Reanimated v4)
import "react-native-gesture-handler";
import "react-native-reanimated";
import "react-native-get-random-values";

/// <reference types="react-native-toast-message" />
import React, {
  useEffect,
  useState,
  useContext,
  useMemo,
  useRef,
  useCallback,
} from "react";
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
import * as Notifications from "expo-notifications"; // ✅ Push tap handling
import * as NavigationBar from "expo-navigation-bar"; // ✅ Android system nav bar inset
import * as Font from "expo-font";
import AsyncStorage from "@react-native-async-storage/async-storage";
WebBrowser.maybeCompleteAuthSession();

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
import SubscriptionScreen from "./src/screens/SubscriptionScreen.tsx";
import CalendarOutfitPlannerScreen from "./src/screens/CalendarOutfitPlannerScreen.tsx";
import SettingsScreen from "./src/screens/SettingsScreen.tsx";
import BudgetTrackerScreen from "./src/screens/BudgetTrackerScreen.tsx"; // ✅ NEW

// ✅ Onboarding flow screens
import OnboardingQuestionnaireScreen from "./src/screens/Onboarding/OnboardingQuestionnaireScreen.tsx";
import OnboardingResultsScreen from "./src/screens/Onboarding/OnboardingResultsScreen.tsx";
import AppTutorialScreen from "./src/screens/Onboarding/AppTutorialScreen.tsx";

import { SnackbarProvider } from "./src/components/SnackbarProvider.tsx";
import { AppErrorBoundary } from "./src/components/AppErrorBoundary.tsx";

import type { RootStackParamList } from "./src/navigation/types.ts";
import Constants from "expo-constants";
import { getRememberMe } from "./src/utils/rememberMe.ts";
import {
  initPushFlow,                           // register token + schedule if enabled
  cancelDailyOutfitNotification,          // logout cleanup
  cancelLaundryReminders,                 // logout cleanup
  saveUserSettings,                       // clear token on logout / sync
  getPermissionStatus,                    // app-state sync
  registerAndStorePushToken,              // app-state sync
} from "./src/utils/push.ts";

// ✅ Onboarding storage flags
import {
  ONBOARDING_COMPLETED_KEY,
  ONBOARDING_TUTORIAL_COMPLETED_KEY,
} from "./src/utils/onboardingStorageKeys.ts";

let Purchases: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Purchases = require("react-native-purchases").default;
} catch {
  Purchases = null;
}

const Stack = createNativeStackNavigator<RootStackParamList>();
// Separate untyped stack for onboarding to avoid touching your RootStackParamList
const OnboardingStack = createNativeStackNavigator();

type RCContextValue = { rcReady: boolean };
const RCContext = React.createContext<RCContextValue>({ rcReady: false });

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

// ✅ Deep linking config — added Onboarding routes + Budget
const linking = {
  prefixes: [Linking.createURL("/"), "wardrobesavvy://"],
  config: {
    screens: {
      // Onboarding stack names (optional deep links)
      OnboardingQuestionnaire: "onboarding/q",
      OnboardingResults: "onboarding/results",
      AppTutorial: "onboarding/tutorial",

      // Main app
      Home: "home",
      Settings: "settings",
      AddItem: "add-item",
      Wardrobe: "wardrobe",
      ProfileSetup: "profile",
      OutfitSuggestions: "suggestions",
      Favorites: "favorites",
      EditItem: "edit-item",
      WardrobeInsights: "insights",
      SavedOutfits: "saved-outfits",
      CalendarPlanner: "calendar",
      Subscription: "subscribe",
      BudgetTracker: "budget",
    },
  },
};

function getNavTheme(scheme: ColorSchemeName): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return { ...base, colors: { ...base.colors, background: "#FFFFFF" } };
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
  const isGuest = useIsGuest(user);

  if (!user) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FFF",
        }}
      >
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
      } catch {}
    })();

    const sub = AppState.addEventListener("change", async (next) => {
      if (!mounted) return;
      if (
        appState.current.match(/active|foreground/) &&
        next.match(/inactive|background/)
      ) {
        try {
          const pref = await getRememberMe();
          if (!pref && auth.currentUser) {
            await auth.signOut();
          }
        } catch {}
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

/** 🔰 OnboardingGate: decides whether to show onboarding or main app */
function OnboardingGate() {
  const [checking, setChecking] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [needsTutorial, setNeedsTutorial] = useState(false);
  const scheme = useColorScheme();

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const completed = await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY);
        const tutorialDone = await AsyncStorage.getItem(ONBOARDING_TUTORIAL_COMPLETED_KEY);

        if (!mounted) return;
        setNeedsOnboarding(completed !== "true");      // Show questionnaire/results if not completed
        setNeedsTutorial(tutorialDone !== "true");     // After results, show tutorial until done
      } catch {
        if (!mounted) return;
        setNeedsOnboarding(true);
        setNeedsTutorial(true);
      } finally {
        if (mounted) setChecking(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (checking) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF" }}>
        <ActivityIndicator size="large" />
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      </View>
    );
  }

  // If onboarding is incomplete, show the onboarding stack
  if (needsOnboarding) {
    return (
      <OnboardingStack.Navigator
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: { backgroundColor: "#FFFFFF" },
        }}
      >
        <OnboardingStack.Screen
          name="OnboardingQuestionnaire"
          component={OnboardingQuestionnaireScreen}
        />
        <OnboardingStack.Screen
          name="OnboardingResults"
          component={OnboardingResultsScreen}
        />
        <OnboardingStack.Screen
          name="AppTutorial"
          component={AppTutorialScreen}
        />
      </OnboardingStack.Navigator>
    );
  }

  // If questionnaire is done but tutorial not yet, show tutorial directly
  if (needsTutorial) {
    return (
      <OnboardingStack.Navigator
        screenOptions={{
          headerShown: false,
          animation: "fade",
          contentStyle: { backgroundColor: "#FFFFFF" },
        }}
      >
        <OnboardingStack.Screen
          name="AppTutorial"
          component={AppTutorialScreen}
        />
      </OnboardingStack.Navigator>
    );
  }

  // Otherwise, fall through to main app (handled by AuthGate’s main stack)
  return null;
}

/** AuthGate waits for Firebase rehydrate and wires RevenueCat user binding */
function AuthGate() {
  // ✅ Hooks declared at top level, before any return
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const { rcReady } = useContext(RCContext);
  const scheme = useColorScheme();
  const prevUidRef = useRef<string | null>(null);

  // These used to be below a conditional return; keep them here to preserve hook order.
  const SavedOutfitsWrapper = useCallback(
    () => <SavedOutfitsGuardedScreen currentUser={user} />,
    [user]
  );
  const SubscriptionWrapper = useCallback(
    () => <SubscriptionGuardedScreen currentUser={user} />,
    [user]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      (async () => {
        // If just signed OUT, clean up schedules and clear token in Firestore
        if (!u && prevUidRef.current) {
          try {
            await cancelDailyOutfitNotification();
            await cancelLaundryReminders();
            await saveUserSettings(prevUidRef.current, { expoPushToken: null } as any);
          } catch (e) {
            console.warn("[Push] logout cleanup failed:", e);
          }
        }
        prevUidRef.current = u?.uid ?? null;
        setUser(u ?? null);
        setReady(true);
      })();
    });
    return unsub;
  }, []);

  // ✅ Register token + (re)schedule daily 8am if enabled, when a real user is present
  useEffect(() => {
    if (!user || user.isAnonymous) return;
    (async () => {
      try {
        await initPushFlow();
      } catch (e) {
        console.warn("[Push] initPushFlow error:", e);
      }
    })();
  }, [user]);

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

  // ✅ Conditional rendering AFTER all hooks and wrappers are declared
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
    return <AuthStack />;
  }

  // 🔰 Run the onboarding gate before main app
  const OnboardingLayer = OnboardingGate();
  if (OnboardingLayer) return OnboardingLayer;

  // Main app stack (post-onboarding)
  return (
    <>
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
        <Stack.Screen
          name="BudgetTracker"
          component={BudgetTrackerScreen}
          options={{ title: "Budget Tracker" }}
        />
      </Stack.Navigator>
    </>
  );
}

export default function App() {
  const [rcReady, setRcReady] = useState(false);
  const colorScheme = useColorScheme();

  // Light-weight font init
  useEffect(() => {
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
    if (!Purchases) return;

    const appOwnership = (Constants as any)?.appOwnership as
      | "expo"
      | "standalone"
      | "guest"
      | undefined;
    const extra: any = (Constants as any)?.expoConfig?.extra ?? {};

    // Keys from env or extra
    const ANDROID_ENV = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
    const IOS_ENV = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
    const WEB_ENV = process.env.EXPO_PUBLIC_REVENUECAT_WEB_API_KEY;

    const ANDROID_EXTRA = extra?.REVENUECAT_ANDROID_API_KEY;
    const IOS_EXTRA = extra?.REVENUECAT_IOS_API_KEY;
    const WEB_EXTRA = extra?.REVENUECAT_WEB_API_KEY;

    const androidKey = ANDROID_ENV || ANDROID_EXTRA || "";
    const iosKey = IOS_ENV || IOS_EXTRA || "";
    const webKey = WEB_ENV || WEB_EXTRA || "";

    (async () => {
      try {
        Purchases.setDebugLogsEnabled(true);

        if (appOwnership === "expo") {
          // Expo Go — use WEB/BROWSER key (starts with rcb_).
          if (!webKey) {
            console.warn(
              "[RevenueCat] Expo Go detected but no WEB API key found (EXPO_PUBLIC_REVENUECAT_WEB_API_KEY). Skipping RC."
            );
            setRcReady(false);
            return;
          }
          console.log("[RevenueCat] Expo Go mode: configuring with WEB key");
          Purchases.configure({ apiKey: webKey as string });
          setRcReady(true);
          return;
        }

        // Dev client / standalone
        if (Platform.OS === "android") {
          console.log("[RC] Android key:", androidKey);
          if (!androidKey) throw new Error("Missing Android RC key");
          Purchases.configure({ apiKey: androidKey });
          console.log("[RevenueCat] Configured on Android");
        } else if (Platform.OS === "ios") {
          console.log("[RC] iOS key:", iosKey);
          if (!iosKey) throw new Error("Missing iOS RC key");
          Purchases.configure({ apiKey: iosKey });
          console.log("[RevenueCat] Configured on iOS");
        } else {
          console.warn(
            "[RevenueCat] Unsupported platform for native RC; skipping."
          );
          setRcReady(false);
          return;
        }

        await Purchases.getOfferings();
        setRcReady(true);
      } catch (e) {
        console.warn("[RevenueCat] configure() failed:", e);
        setRcReady(false);
      }
    })();
  }, []);

  // ✅ Android system nav bar: inset + transparent + matching icon style
  useEffect(() => {
    if (Platform.OS === "android") {
      NavigationBar.setBehaviorAsync("inset-swipe").catch(() => {});
      NavigationBar.setBackgroundColorAsync("transparent").catch(() => {});
      // Match icon contrast with your theme background
      NavigationBar.setButtonStyleAsync(colorScheme === "dark" ? "light" : "dark").catch(() => {});
    }
  }, [colorScheme]);

  // ✅ Global listener: when a user taps a push notification, open its deep link
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const deepLink = response.notification.request.content.data?.deepLink as
          | string
          | undefined;
        if (deepLink) {
          Linking.openURL(deepLink).catch((e) =>
            console.warn("[Push] Linking.openURL failed:", e)
          );
        }
      }
    );
    return () => sub.remove();
  }, []);

  // ✅ Cold-start handling: if app launched from a tapped notification
  useEffect(() => {
    (async () => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        const deepLink =
          last?.notification?.request?.content?.data?.deepLink as
            | string
            | undefined;
        if (deepLink) {
          Linking.openURL(deepLink).catch((e) =>
            console.warn("[Push] initial deep link open failed:", e)
          );
        }
      } catch (e) {
        console.warn("[Push] getLastNotificationResponseAsync failed:", e);
      }
    })();
  }, []);

  // ✅ App-state sync: if user toggled notifications in OS settings, keep Firestore token in sync and (re)schedule
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (state) => {
      if (state !== "active") return;
      const user = auth.currentUser;
      if (!user) return;

      try {
        const status = await getPermissionStatus();
        if (status !== "granted") {
          await saveUserSettings(user.uid, { expoPushToken: null } as any);
        } else {
          await registerAndStorePushToken();
          await initPushFlow(); // re-apply saved preferences (e.g., notifyDailyOutfit)
        }
      } catch (e) {
        console.warn("[Push] app-state permission sync failed:", e);
      }
    });
    return () => sub.remove();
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
                  <AppErrorBoundary>
                    <NavigationContainer
                      ref={navigationRef}
                      theme={getNavTheme(colorScheme)}
                      linking={linking}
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
