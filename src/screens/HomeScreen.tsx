// src/screens/HomeScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  ScrollView,
  Alert,
  Linking,
  StyleSheet,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { auth } from "../firebase.ts";
import { signOut } from "firebase/auth";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.ts";
import { images } from "../../assets/images.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";

type HomeScreenNav = NativeStackNavigationProp<RootStackParamList, "Home">;

export default function HomeScreen() {
  const navigation = useNavigation<HomeScreenNav>();
  const t = useTheme();
  const [loading, setLoading] = useState(false);

  const handleLogout = () => {
    Alert.alert("Confirm Logout", "Are you sure you want to log out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          setLoading(true);
          try {
            await signOut(auth);
          } catch (error: any) {
            Alert.alert("Logout Failed", error.message);
          } finally {
            setLoading(false);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }}>
      <StatusBar style="dark" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: "center",
          padding: t.spacing(6),
          paddingBottom: t.spacing(10),
        }}
      >
        {/* ===== Header Card (icon + title + tagline) ===== */}
        <View
          accessibilityRole="header"
          style={[
            styles.headerCard,
            {
              backgroundColor: t.colors.white,
              borderRadius: t.radius.lg,
              shadowColor: t.colors.black,
            },
          ]}
        >
          <Image
            source={images.headerIcon} // <-- This is your PNG header (hanger + sparkle)
            accessibilityLabel="Wardrobe Savvy hanger icon"
            style={styles.headerIcon}
            resizeMode="contain"
          />
          <Text style={[t.textStyles.h1, styles.headerTitle]}>
            Wardrobe Savvy
          </Text>
          <Text style={[t.textStyles.muted, styles.headerTagline]}>
            What would AI wear? ✨
          </Text>
        </View>

        {/* ===== Main Actions (Primary) ===== */}
        <PrimaryButton
          title="👕 Add New Item"
          onPress={() => navigation.navigate("AddItem")}
          style={{ marginTop: t.spacing(6), marginBottom: t.spacing(4), alignSelf: "stretch" }}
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
          title="🗓️ Outfit Calendar"
          onPress={() => navigation.navigate("CalendarPlanner")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        <SecondaryButton
          title="❤️ Favorites"
          onPress={() => navigation.navigate("Favorites")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        <SecondaryButton
          title="👤 Profile Setup"
          onPress={() => navigation.navigate("ProfileSetup")}
          style={{ marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        {/* ===== Subscribe CTA ===== */}
        <PrimaryButton
          title="✨ Go Pro (Subscribe)"
          onPress={() => navigation.navigate("Subscription")}
          style={{ marginTop: t.spacing(2), marginBottom: t.spacing(4), alignSelf: "stretch" }}
        />

        {/* ===== Logout ===== */}
        <PrimaryButton
          title={loading ? "Logging Out..." : "🚪 Logout"}
          onPress={handleLogout}
          disabled={loading}
          style={{
            backgroundColor: t.colors.muted,
            alignSelf: "stretch",
          }}
        />

        {/* ===== Footer Links ===== */}
        <View style={{ marginTop: t.spacing(8), alignItems: "center" }}>
          <Text
            style={[t.textStyles.muted, styles.link]}
            onPress={() =>
              Linking.openURL(
                "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"
              )
            }
          >
            Terms of Use
          </Text>
          <Text
            style={[t.textStyles.muted, styles.link, { marginTop: t.spacing(2) }]}
            onPress={() =>
              Linking.openURL(
                "https://odd-minnow-ae2.notion.site/Privacy-Policy-2390e065a90c80429d34e87d5e0f64dd"
              )
            }
          >
            Privacy Policy
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerCard: {
    width: "100%",
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: "center",
    // soft shadow
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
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
