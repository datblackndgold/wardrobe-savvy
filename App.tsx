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
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import * as NavigationBar from "expo-navigation-bar";
import * as Font from "expo-font";
import AsyncStorage from "@react-native-async-storage/async-storage";
WebBrowser.maybeCompleteAuthSession();

import app, { auth } from "./src/firebase.ts";
import { onAuthStateChanged, type User } from "firebase/auth";

// Toast (global)
import Toast from "react-native-toast-message";

// Contexts
import { AuthProvider } from "./src/context/AuthContext.tsx";
import { GamificationProvider } from "./src/context/GamificationContext.tsx";
import { UserProvider } from "./src/context/UserContext.tsx";

// Screens / Nav
import AuthStack from "./src/navigation/AuthStack.tsx";
import HomeScreen from "./src/screens/HomeScreen.tsx";
import WearDiaryScreen from "./src/screens/WearDiaryScreen.tsx";
import WardrobeCareScreen from "./src/screens/WardrobeCareScreen.tsx";
import CollectionsScreen from "./src/screens/CollectionsScreen.tsx";
import CollectionDetailScreen from "./src/screens/CollectionDetailScreen.tsx";
import ShoppingListScreen from "./src/screens/ShoppingListScreen.tsx";
import WardrobeExportScreen from "./src/screens/WardrobeExportScreen.tsx";
import BulkImportScreen from "./src/screens/BulkImportScreen.tsx";
import { StudioProvider } from "./src/features/studio/StudioProvider.tsx";
import AddItemScreen from "./src/screens/AddItemScreen.tsx";
import WardrobeScreen from "./src/screens/WardrobeScreen.tsx";
import ProfileSetupScreen from "./src/screens/ProfileSetupScreen.tsx";
import OutfitSuggestionsScreen from "./src/screens/OutfitSuggestionsScreen.tsx";
import FavoritesScreen from "./src/screens/FavoritesScreen.tsx";
import EditItemScreen from "./src/screens/EditItemScreen.tsx";
import WardrobeInsightsScreen from "./src/screens/WardrobeInsightsScreen.tsx";
import SavedOutfitsScreen from "./src/screens/SavedOutfitsScreen.tsx";
import SubscriptionScreen from "./src/screens/SubscriptionScreen.tsx";
import SettingsScreen from "./src/screens/SettingsScreen.tsx";
import BudgetTrackerScreen from "./src/screens/BudgetTrackerScreen.tsx";
import ProfileScreen from "./src/screens/ProfileScreen.tsx";
import "./src/utils/calendarLocale.ts";

// ✅ Calendar + Try-On screens
import OutfitCalendarScreen from "./src/screens/OutfitCalendarScreen.tsx";
import VirtualTryOnScreen from "./src/screens/VirtualTryOnScreen.tsx";

// ✅ NEW: Try-On History + Detail
import TryOnHistoryScreen from "./src/screens/TryOnHistoryScreen.tsx";
import TryOnDetailScreen from "./src/screens/TryOnDetailScreen.tsx";

// Onboarding flow
import OnboardingQuestionnaireScreen from "./src/screens/Onboarding/OnboardingQuestionnaireScreen.tsx";
import OnboardingResultsScreen from "./src/screens/Onboarding/OnboardingResultsScreen.tsx";
import AppTutorialScreen from "./src/screens/Onboarding/AppTutorialScreen.tsx";

import { SnackbarProvider } from "./src/components/SnackbarProvider.tsx";
import { AppErrorBoundary } from "./src/components/AppErrorBoundary.tsx";
import type { RootStackParamList } from "./src/navigation/types.ts";

// Preferences / Push utils
import { getRememberMe } from "./src/utils/rememberMe.ts";
import {
  initPushFlow,
  cancelDailyOutfitNotification,
  cancelLaundryReminders,
  saveUserSettings,
  getPermissionStatus,
  registerAndStorePushToken,
} from "./src/utils/push.ts";

// Onboarding flags
import {
  ONBOARDING_COMPLETED_KEY,
  ONBOARDING_TUTORIAL_COMPLETED_KEY,
} from "./src/utils/onboardingStorageKeys.ts";

// Analytics
import * as Analytics from "./src/utils/analytics.ts";

// Ensure profile callable
import { ensureProfile } from "./src/utils/ensureProfile.ts";

import Constants from "expo-constants";

// Root navigation ref
import {
  navigationRef,
  isNavReady,
  markNavReady,
} from "./src/navigation/rootNavigation.ts";

// Paper (Snackbar/Portal provider)
import { Provider as PaperProvider } from "react-native-paper";

const Stack = createNativeStackNavigator<RootStackParamList>();
const OnboardingStack = createNativeStackNavigator();

// RevenueCat
let Purchases: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Purchases = require("react-native-purchases").default;
} catch {
  Purchases = null;
}

type RCContextValue = { rcReady: boolean };
const RCContext = React.createContext<RCContextValue>({ rcReady: false });

/* ----------------------------------------------------------------------------
 * Deep linking
 * -------------------------------------------------------------------------- */
const linking = {
  prefixes: [Linking.createURL("/"), "wardrobesavvy://"],
  config: {
    screens: {
      // Onboarding
      OnboardingQuestionnaire: "onboarding/q",
      OnboardingResults: "onboarding/results",
      AppTutorial: "onboarding/tutorial",

      // Main
      Home: "home",
      Settings: "settings",
      AddItem: "add-item",
      Wardrobe: "wardrobe",

      // ✅ Map "profile" to the Profile screen (used by tutorial)
      Profile: "profile",

      // ✅ Move ProfileSetup off "profile" to avoid collision
      ProfileSetup: "profile-setup",

      OutfitSuggestions: "suggestions",
      Favorites: "favorites",
      EditItem: "edit-item",
      WardrobeInsights: "insights",
      SavedOutfits: "saved-outfits",

      // ✅ Calendar (kept as CalendarPlanner route name for backward compatibility)
      CalendarPlanner: "calendar",

      // ✅ Try-On
      VirtualTryOn: "try-on",
      TryOnHistory: "try-on/history",
      TryOnDetail: "try-on/:tryOnId",

      Subscription: "subscribe",
      Paywall: "paywall",
      BudgetTracker: "budget",
    },
  },
};

function safeOpenDeepLink(url: string) {
  let attempts = 0;
  const MAX = 50; // ~5s
  const tick = () => {
    if (isNavReady()) {
      Linking.openURL(url).catch((e) =>
        console.warn("[DeepLink] openURL failed:", e)
      );
    } else if (attempts++ < MAX) {
      setTimeout(tick, 100);
    } else {
      Linking.openURL(url).catch((e) =>
        console.warn("[DeepLink] openURL (last try) failed:", e)
      );
    }
  };
  tick();
}

/* ----------------------------------------------------------------------------
 * Theme
 * -------------------------------------------------------------------------- */
function getNavTheme(scheme: ColorSchemeName): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return { ...base, colors: { ...base.colors, background: "#FFFFFF" } };
}

/* ----------------------------------------------------------------------------
 * Guards
 * -------------------------------------------------------------------------- */
function useIsGuest(user: User | null) {
  return useMemo(() => !!user?.isAnonymous, [user]);
}

function RequireFullAccount({
  user,
  children,
  allowGuests = false,
}: {
  user: User | null;
  children: React.ReactNode;
  allowGuests?: boolean;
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

  if (allowGuests || !isGuest) return <>{children}</>;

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
    <RequireFullAccount user={currentUser} allowGuests>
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
 * EphemeralSessionGuard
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

/* ----------------------------------------------------------------------------
 * OnboardingSwitch
 * -------------------------------------------------------------------------- */
function OnboardingSwitch({ children }: { children: React.ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [needsTutorial, setNeedsTutorial] = useState(false);
  const scheme = useColorScheme();

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const completed = await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY);
        const tutorialDone = await AsyncStorage.getItem(
          ONBOARDING_TUTORIAL_COMPLETED_KEY
        );

        if (!mounted) return;
        setNeedsOnboarding(completed !== "true");
        setNeedsTutorial(tutorialDone !== "true");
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
        <OnboardingStack.Screen name="AppTutorial">
          {() => (
            <AppTutorialScreen
              onFinish={() => {
                setNeedsOnboarding(false);
                setNeedsTutorial(false);
              }}
            />
          )}
        </OnboardingStack.Screen>
      </OnboardingStack.Navigator>
    );
  }

  if (needsTutorial) {
    return (
      <OnboardingStack.Navigator
        screenOptions={{
          headerShown: false,
          animation: "fade",
          contentStyle: { backgroundColor: "#FFFFFF" },
        }}
      >
        <OnboardingStack.Screen name="AppTutorial">
          {() => (
            <AppTutorialScreen
              onFinish={() => {
                setNeedsOnboarding(false);
                setNeedsTutorial(false);
              }}
            />
          )}
        </OnboardingStack.Screen>
      </OnboardingStack.Navigator>
    );
  }

  return <>{children}</>;
}

/* ----------------------------------------------------------------------------
 * Auth Gate
 * -------------------------------------------------------------------------- */
function AuthGate() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const { rcReady } = useContext(RCContext);
  const scheme = useColorScheme();
  const prevUidRef = useRef<string | null>(null);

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
            await saveUserSettings(prevUidRef.current, {
              expoPushToken: null,
            } as any);
          } catch (e) {
            console.warn("[Push] logout cleanup failed:", e);
          }
        }

        prevUidRef.current = u?.uid ?? null;
        setUser(u ?? null);

        // Ensure users/{uid} root doc exists
        if (u?.uid) {
          try {
            await ensureProfile();
          } catch (e) {
            console.warn("[ensureProfile] failed:", e);
          }
        }

        setReady(true);
      })();
    });
    return unsub;
  }, []);

  // Register token + (re)schedule daily 8am if enabled, when a real user is present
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

  // RevenueCat user binding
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
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      </View>
    );
  }

  if (!user) {
    return <AuthStack />;
  }

  return (
    <>
      <EphemeralSessionGuard />
      <StudioProvider>
      <OnboardingSwitch>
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
          initialRouteName="Home"
        >
          <Stack.Screen name="Home" component={HomeScreen} options={{ title: "Wardrobe Savvy" }} />
          <Stack.Screen name="WearDiary" component={WearDiaryScreen} options={{ headerShown: false }} />
          <Stack.Screen name="WardrobeCare" component={WardrobeCareScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Collections" component={CollectionsScreen} options={{ headerShown: false }} />
          <Stack.Screen name="CollectionDetail" component={CollectionDetailScreen} options={{ headerShown: false }} />
          <Stack.Screen name="ShoppingList" component={ShoppingListScreen} options={{ headerShown: false }} />
          <Stack.Screen name="WardrobeExport" component={WardrobeExportScreen} options={{ headerShown: false }} />
          <Stack.Screen name="BulkImport" component={BulkImportScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="Profile" component={ProfileScreen} />
          <Stack.Screen name="AddItem" component={AddItemScreen} />
          <Stack.Screen name="Wardrobe" component={WardrobeScreen} options={{ headerShown: false }} />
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
          <Stack.Screen name="SavedOutfits" component={SavedOutfitsWrapper} />

          {/* ✅ UPDATED: CalendarPlanner now uses your new OutfitCalendarScreen */}
          <Stack.Screen
            name="CalendarPlanner"
            component={OutfitCalendarScreen}
            options={{ headerShown: false }}
          />

          {/* ✅ Try-On */}
          <Stack.Screen
            name="VirtualTryOn"
            component={VirtualTryOnScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="TryOnHistory"
            component={TryOnHistoryScreen}
            options={{ title: "Try-On History" }}
          />
          <Stack.Screen
            name="TryOnDetail"
            component={TryOnDetailScreen}
            options={{ title: "Try-On" }}
          />

          <Stack.Screen
            name="Subscription"
            component={SubscriptionWrapper}
            options={{ headerShown: false, presentation: "modal" }}
          />
          <Stack.Screen
            name="Paywall"
            component={SubscriptionWrapper}
            options={{ headerShown: false, presentation: "modal" }}
          />
          <Stack.Screen
            name="BudgetTracker"
            component={BudgetTrackerScreen}
            options={{ title: "Budget Tracker" }}
          />
        </Stack.Navigator>
      </OnboardingSwitch>
      </StudioProvider>
    </>
  );
}

/* ----------------------------------------------------------------------------
 * Root App
 * -------------------------------------------------------------------------- */
export default function App() {
  const [rcReady, setRcReady] = useState(false);
  const colorScheme = useColorScheme();

  // Light-weight font init
  useEffect(() => {
    Font.loadAsync({});
  }, []);

  // Boot logs
  useEffect(() => {
    const env = String(process.env.EXPO_PUBLIC_ENV || "").toLowerCase();
    // @ts-ignore
    console.log("[BOOT] EXPO_PUBLIC_ENV =", env);
    // @ts-ignore
    console.log("[BOOT] Firebase projectId =", app?.options?.projectId);
    console.log("[BOOT] currentUser at boot =", auth.currentUser?.uid || "null");
  }, []);

  // Analytics init once
  useEffect(() => {
    (async () => {
      try {
        await Analytics.init();
      } catch (e) {
        console.warn("[Analytics] init failed:", e);
      }
    })();
  }, []);

  // RevenueCat configure
  useEffect(() => {
    if (!Purchases) return;

    const appOwnership = (Constants as any)?.appOwnership as
      | "expo"
      | "standalone"
      | "guest"
      | undefined;
    const extra: any = (Constants as any)?.expoConfig?.extra ?? {};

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

        if (Platform.OS === "android") {
          console.log("[RC] Android key:", androidKey ? "[present]" : "[missing]");
          if (!androidKey) throw new Error("Missing Android RC key");
          Purchases.configure({ apiKey: androidKey });
          console.log("[RevenueCat] Configured on Android");
        } else if (Platform.OS === "ios") {
          console.log("[RC] iOS key:", iosKey ? "[present]" : "[missing]");
          if (!iosKey) throw new Error("Missing iOS RC key");
          Purchases.configure({ apiKey: iosKey });
          console.log("[RevenueCat] Configured on iOS");
        } else {
          console.warn("[RevenueCat] Unsupported platform for native RC; skipping.");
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

  // Android system nav bar: inset + transparent + matching icon style
  useEffect(() => {
    if (Platform.OS === "android") {
      NavigationBar.setBehaviorAsync("inset-swipe").catch(() => {});
      NavigationBar.setBackgroundColorAsync("transparent").catch(() => {});
      NavigationBar.setButtonStyleAsync(
        colorScheme === "dark" ? "light" : "dark"
      ).catch(() => {});
    }
  }, [colorScheme]);

  // When a user taps a push notification, open its deep link
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const deepLink = response.notification.request.content.data?.deepLink as
          | string
          | undefined;
        if (deepLink) {
          safeOpenDeepLink(deepLink);
        }
      }
    );
    return () => sub.remove();
  }, []);

  // Cold-start handling: if app launched from a tapped notification
  useEffect(() => {
    (async () => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        const deepLink =
          last?.notification?.request?.content?.data?.deepLink as
            | string
            | undefined;
        if (deepLink) {
          safeOpenDeepLink(deepLink);
        }
      } catch (e) {
        console.warn("[Push] getLastNotificationResponseAsync failed:", e);
      }
    })();
  }, []);

  // App-state sync: keep Firestore push token in sync with OS permission changes
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (state) => {
      const user = auth.currentUser;
      if (state !== "active" || !user) return;

      try {
        const status = await getPermissionStatus();
        if (status !== "granted") {
          await saveUserSettings(user.uid, { expoPushToken: null } as any);
        } else {
          await registerAndStorePushToken();
          await initPushFlow();
        }
      } catch (e) {
        console.warn("[Push] app-state permission sync failed:", e);
      }
    });
    return () => sub.remove();
  }, []);

  // Analytics screen tracking
  const getActiveRouteName = () => navigationRef.getCurrentRoute()?.name;
  const handleOnReady = useCallback(() => {
    const routeName = getActiveRouteName();
    if (routeName) Analytics.screen(routeName);
  }, []);
  const handleOnStateChange = useCallback(() => {
    const routeName = getActiveRouteName();
    if (routeName) Analytics.screen(routeName);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar
          style={colorScheme === "dark" ? "light" : "dark"}
          translucent={false}
          animated
        />
        <PaperProvider>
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
                        onReady={() => {
                          markNavReady(); // ensure deep links are safe to open
                          handleOnReady(); // analytics
                        }}
                        onStateChange={handleOnStateChange}
                      >
                        <AuthGate />
                      </NavigationContainer>
                    </AppErrorBoundary>

                    {/* Global toast host for XP, save, feedback, etc. */}
                    <Toast />
                  </SnackbarProvider>
                </UserProvider>
              </GamificationProvider>
            </AuthProvider>
          </RCContext.Provider>
        </PaperProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
