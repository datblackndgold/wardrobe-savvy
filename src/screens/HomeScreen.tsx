// src/screens/HomeScreen.tsx
import React, { useState, useLayoutEffect } from "react";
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

// ✅ NEW: Suggested Changes panel (no loadItems/includeWeather props needed)
import SuggestedChangesPanel from "../components/SuggestedChangesPanel.tsx";

type HomeScreenNav = NativeStackNavigationProp<RootStackParamList, "Home">;

export default function HomeScreen() {
  const navigation = useNavigation<HomeScreenNav>();
  const t = useTheme();
  const [loading, setLoading] = useState(false);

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
            <Ionicons name="trophy-outline" size={22} color={t.colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate("Settings")}
            style={{ paddingHorizontal: 8, paddingVertical: 4 }}
            accessibilityLabel="Open settings"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            testID="header-settings-button"
          >
            <Ionicons name="settings-outline" size={22} color={t.colors.textPrimary} />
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
            style={[t.textStyles.h1, styles.headerTitle, { color: t.colors.textPrimary }]}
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

        {/* ===== Suggested Changes Panel (Phase 1 ready) ===== */}
        <View style={{ alignSelf: "stretch", marginBottom: t.spacing(4) }}>
          <SuggestedChangesPanel
            uid={auth.currentUser?.uid}
            // collapsed by default on Home; you can set false if you want it open
            collapsedDefault={true}
          // For Phase 2 (weather), pass a forecast prop when you wire weather in
          // forecast={yourForecastObject}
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
        <SecondaryButton
          title="📊 Wardrobe Insights"
          onPress={() => navigation.navigate("WardrobeInsights")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />
        {/* ✅ Budget Tracker */}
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
        {/* ✅ Profile routes */}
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
            style={[t.textStyles.small, styles.link, { color: t.colors.textSecondary }]}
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
