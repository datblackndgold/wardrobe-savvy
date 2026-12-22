// src/screens/HomeScreen.tsx
import React, { useState, useLayoutEffect, useCallback } from "react";
import { View, Alert, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { auth } from "../firebase.ts";
import { signOut } from "firebase/auth";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.ts";
import { useTheme } from "../context/ThemeContext.tsx";


// ✅ Pro limits (Virtual Try-On gate lives here)
import { getLimits } from "../utils/proLimits.ts";

// ✅ Snackbar (your provider)
import { useSnackbar } from "../components/SnackbarProvider";

import StudioDashboard from "../features/studio/StudioDashboard.tsx";

type HomeScreenNav = NativeStackNavigationProp<RootStackParamList, "Home">;

export default function HomeScreen() {
  const navigation = useNavigation<HomeScreenNav>();
  const t = useTheme();
  const [loading, setLoading] = useState(false);

  // Snackbar-safe helper
  const { showSnack: safeSnack } = useSnackbar();

  // ✅ DEV BYPASS so you can test Try-On without Pro while developing
  // Set to false when you want to test the paywall flow in dev.
  const BYPASS_VTO_PAYWALL_IN_DEV = true;

  // Header actions: trophy (Profile) + settings
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <TouchableOpacity
            onPress={() => navigation.navigate("Profile")}
            style={{ paddingHorizontal: 8, paddingVertical: 4, marginRight: 2 }}
            accessibilityLabel="Open Profile & Badges"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            testID="header-profile-button"
          >
            <Ionicons
              name="trophy-outline"
              size={22}
              color={t.colors.textPrimary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate("Settings")}
            style={{ paddingHorizontal: 8, paddingVertical: 4 }}
            accessibilityLabel="Open settings"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            testID="header-settings-button"
          >
            <Ionicons
              name="settings-outline"
              size={22}
              color={t.colors.textPrimary}
            />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation, t.colors.textPrimary]);

  const handleLogout = () => {
    Alert.alert("Confirm Logout", "Are you sure you want to log out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          if (loading) return;
          setLoading(true);
          try {
            await signOut(auth);
          } catch (error: any) {
            Alert.alert("Logout Failed", error?.message || "Please try again.");
          } finally {
            setLoading(false);
          }
        },
      },
    ]);
  };

  // --- Helper: treat ANY active entitlement as Pro if specific ID isn't present
  function anyActiveEntitlement(info: any): boolean {
    try {
      const active = info?.entitlements?.active ?? {};
      return Object.keys(active).length > 0;
    } catch {
      return false;
    }
  }

  // ✅ Virtual Try-On button handler (Pro gate)
  const handleOpenVirtualTryOn = useCallback(async () => {
    // 1) Dev bypass (lets you test the feature in Expo Go/dev builds)
    if (__DEV__ && BYPASS_VTO_PAYWALL_IN_DEV) {
      navigation.navigate("VirtualTryOn");
      return;
    }

    // 2) Production / real gate: verify Pro via RevenueCat and then apply prolimits.ts
    try {
      // Dynamic import so Expo Go doesn’t crash at startup
      const purchases = await import("../utils/purchases.ts");
      purchases.ensureConfigured?.();

      const info = await purchases.getCustomerInfo?.();
      const isPro =
        purchases.hasActiveEntitlement?.(info as any, purchases.ENTITLEMENT_ID) ||
        anyActiveEntitlement(info);

      const limits = getLimits(!!isPro);

      if (!limits.virtualTryOnEnabled) {
        safeSnack("You need Pro to use Virtual Try-On.");
        navigation.navigate("Subscription", {
          // optional params if you want later
          // paywallReason: "virtualTryOn",
        } as any);
        return;
      }

      navigation.navigate("VirtualTryOn");
    } catch (e) {
      // If we can’t verify Pro (network/native issues), route to paywall
      safeSnack("You need Pro to use Virtual Try-On.");
      navigation.navigate("Subscription", {} as any);
    }
  }, [navigation, safeSnack]);

  return <StudioDashboard openTryOn={handleOpenVirtualTryOn} onLogout={handleLogout} loggingOut={loading} />;
}
