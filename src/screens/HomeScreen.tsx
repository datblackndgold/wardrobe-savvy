// src/screens/HomeScreen.tsx
import React, { useState, useLayoutEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  Alert,
  Linking,
  StyleSheet,
  Image,
  TouchableOpacity,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { auth } from "../firebase.ts";
import { signOut } from "firebase/auth";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.ts";
import { images } from "../../assets/images.ts"; // headerIcon only
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";

// ✅ Suggested Changes panel
import SuggestedChangesPanel from "../components/SuggestedChangesPanel.tsx";

// ✅ Pro limits (Virtual Try-On gate lives here)
import { getLimits } from "../utils/proLimits.ts";

// ✅ Snackbar (your provider)
import { useSnackbar } from "../components/SnackbarProvider";

type HomeScreenNav = NativeStackNavigationProp<RootStackParamList, "Home">;

export default function HomeScreen() {
  const navigation = useNavigation<HomeScreenNav>();
  const t = useTheme();
  const [loading, setLoading] = useState(false);

  // Snackbar-safe helper
  const snackbar = useSnackbar();
  const safeSnack = (msg: string) => {
    try {
      (snackbar as any)?.show?.(msg) ||
        (snackbar as any)?.showSnackbar?.(msg) ||
        (snackbar as any)?.notify?.(msg) ||
        Alert.alert("Info", msg);
    } catch {
      Alert.alert("Info", msg);
    }
  };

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
    const env = (process.env.EXPO_PUBLIC_ENV || "").toLowerCase();
    if ((env !== "production" || __DEV__) && BYPASS_VTO_PAYWALL_IN_DEV) {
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
  }, [navigation]);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.background }}
      edges={["top", "left", "right"]}
    >
      <StatusBar style="dark" />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: "center",
          padding: t.spacing(6),
          paddingBottom: t.spacing(14),
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Header ===== */}
        <View style={styles.headerFlat}>
          <Image
            source={images.headerIcon}
            accessibilityLabel="Wardrobe Savvy hanger icon"
            style={styles.headerIcon}
            resizeMode="contain"
          />
          <Text
            style={[
              t.textStyles.h1,
              styles.headerTitle,
              { color: t.colors.textPrimary },
            ]}
          >
            Wardrobe Savvy
          </Text>
          <Text
            style={[
              t.textStyles.small,
              styles.headerTagline,
              { color: t.colors.textSecondary },
            ]}
          >
            What would AI wear? ✨
          </Text>
        </View>

        {/* ===== Suggested Changes Panel ===== */}
        <View style={{ alignSelf: "stretch", marginBottom: t.spacing(4) }}>
          <SuggestedChangesPanel
            uid={auth.currentUser?.uid}
            collapsedDefault={true}
          />
        </View>

        {/* ===== Main Actions ===== */}
        <PrimaryButton
          title="👕 Add New Item"
          onPress={() => navigation.navigate("AddItem")}
          style={{
            marginTop: t.spacing(2),
            marginBottom: t.spacing(4),
            alignSelf: "stretch",
          }}
        />

        <PrimaryButton
          title="🤖 Suggested Outfits"
          onPress={() => navigation.navigate("OutfitSuggestions")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        {/* ===== Secondary Actions ===== */}
        <SecondaryButton
          title="👚 View Wardrobe"
          onPress={() => navigation.navigate("Wardrobe")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />
        <SecondaryButton
          title="🧩 Saved Outfits"
          onPress={() => navigation.navigate("SavedOutfits")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />
        <SecondaryButton
          title="🗓️ Outfit Calendar"
          onPress={() => navigation.navigate("CalendarPlanner")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        {/* ✅ Virtual Try-On entry point (Pro gated) */}
        <SecondaryButton
          title="🪞 Virtual Try-On"
          onPress={handleOpenVirtualTryOn}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        <SecondaryButton
          title="📊 Wardrobe Insights"
          onPress={() => navigation.navigate("WardrobeInsights")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />
        <SecondaryButton
          title="💸 Budget Tracker"
          onPress={() => navigation.navigate("BudgetTracker")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />
        <SecondaryButton
          title="❤️ Favorites"
          onPress={() => navigation.navigate("Favorites")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />
        <SecondaryButton
          title="🏅 Profile & Badges"
          onPress={() => navigation.navigate("Profile")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />
        <SecondaryButton
          title="👤 Profile Setup"
          onPress={() => navigation.navigate("ProfileSetup")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        {/* ===== Subscribe / Logout ===== */}
        <PrimaryButton
          title="✨ Go Pro (Subscribe)"
          onPress={() => navigation.navigate("Subscription")}
          style={{
            marginTop: t.spacing(2),
            marginBottom: t.spacing(4),
            alignSelf: "stretch",
          }}
        />

        <PrimaryButton
          title={loading ? "Logging Out..." : "🚪 Logout"}
          onPress={handleLogout}
          style={{
            backgroundColor: t.colors.muted,
            alignSelf: "stretch",
          }}
        />

        {/* ===== Footer Links ===== */}
        <View style={{ marginTop: t.spacing(8), alignItems: "center" }}>
          <Text
            style={[
              t.textStyles.small,
              styles.link,
              { color: t.colors.textSecondary },
            ]}
            onPress={() =>
              Linking.openURL(
                "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"
              )
            }
            accessibilityRole="link"
          >
            Terms of Use
          </Text>

          <Text
            style={[
              t.textStyles.small,
              styles.link,
              { marginTop: t.spacing(2), color: t.colors.textSecondary },
            ]}
            onPress={() =>
              Linking.openURL(
                "https://odd-minnow-ae2.notion.site/Privacy-Policy-2390e065a90c80429d34e87d5e0f64dd"
              )
            }
            accessibilityRole="link"
          >
            Privacy Policy
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerFlat: {
    width: "100%",
    alignItems: "center",
    marginBottom: 16,
  },
  headerIcon: {
    width: 96,
    height: 96,
    marginBottom: 8,
  },
  headerTitle: {
    textAlign: "center",
  },
  headerTagline: {
    textAlign: "center",
    marginTop: 6,
  },
  link: {
    textDecorationLine: "underline",
  },
});
