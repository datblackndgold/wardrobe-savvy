// src/screens/ProfileSetupScreen.tsx
import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Picker } from "@react-native-picker/picker";
import {
  auth,
  db,
  signInAsGuest,
  linkWithEmailPassword,
  linkWithApple,
  linkWithGoogle,
} from "../firebase.ts";
import { doc, setDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { Ionicons } from "@expo/vector-icons";
import { deleteUser } from "firebase/auth";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import { useUser } from "../context/UserContext.tsx";

// 🔐 Auth providers (optional – used only when upgrading)
import * as AppleAuthentication from "expo-apple-authentication";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import Constants from "expo-constants";
WebBrowser.maybeCompleteAuthSession();

// ✅ Typed, safe global nav helpers
import {
  resetTo as rootResetTo,
  hasRoute as navHasRoute,
  isNavReady as navReady,
} from "../navigation/rootNavigation.ts";

const STYLE_OPTIONS = [
  "Minimalist",
  "Streetwear",
  "Athleisure",
  "Classic",
  "Business",
  "Bohemian",
  "Sporty",
  "Formal",
  "Trendy",
  "Vintage",
  "Preppy",
  "Punk",
  "Y2K",
  "Goth",
  "Outdoorsy",
  "Casual",
  "Artsy",
];

const SKIN_TONES = [
  "Fair",
  "Light",
  "Medium",
  "Olive",
  "Tan",
  "Brown",
  "Dark",
  "Deep",
];

const BODY_TYPES = [
  "Ectomorph (Lean)",
  "Mesomorph (Muscular)",
  "Endomorph (Curvy)",
  "Athletic",
  "Petite",
  "Tall",
  "Plus Size",
  "Slim Thick",
  "Broad Shoulders",
  "Pear-Shaped",
  "Hourglass",
  "Rectangle",
  "Inverted Triangle",
];

type Props = {
  navigation?: NativeStackNavigationProp<RootStackParamList, "ProfileSetup">;
};

export default function ProfileSetupScreen({ navigation }: Props) {
  const theme = useTheme();
  const nav = navigation ?? (useNavigation() as any);
  const { profile, setProfile, loadingProfile } = useUser();

  const [skinTone, setSkinTone] = useState(profile?.skinTone || "");
  const [bodyType, setBodyType] = useState(profile?.bodyType || "");
  const [preferredStyles, setPreferredStyles] = useState<string[]>(
    profile?.preferredStyles || []
  );
  const [saving, setSaving] = useState(false);

  // Account/upgrade local state
  const [busyAccountAction, setBusyAccountAction] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Google auth session (read from env first, then from app.config -> extra)
  const [googleRequest, , googlePromptAsync] = Google.useAuthRequest({
    iosClientId:
      process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
      (Constants.expoConfig?.extra as any)?.GOOGLE_IOS_CLIENT_ID,
    androidClientId:
      process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
      (Constants.expoConfig?.extra as any)?.GOOGLE_ANDROID_CLIENT_ID,
    clientId:
      process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID ||
      (Constants.expoConfig?.extra as any)?.GOOGLE_EXPO_CLIENT_ID,
  });

  const H_PAD = useMemo(() => 16, []);

  // keep local state in sync with profile from context
  useEffect(() => {
    if (profile) {
      setSkinTone(profile.skinTone || "");
      setBodyType(profile.bodyType || "");
      setPreferredStyles(profile.preferredStyles || []);
    }
  }, [profile]);

  // ---- UI helpers ----
  const toggleStyle = (style: string) => {
    setPreferredStyles((prev) =>
      prev.includes(style) ? prev.filter((s) => s !== style) : [...prev, style]
    );
  };

  // ✅ Centralized, *safe* post-auth navigation (no hard-coded "Home")
  function goToMainAppOrBack() {
    // If this screen is on a stack that can go back (e.g., presented from Settings), prefer goBack.
    if (nav?.canGoBack?.()) {
      nav.goBack();
      return;
    }

    // Otherwise, use global nav only if ready and the route exists.
    if (navReady()) {
      // Choose the first available main route, in priority order:
      const candidates: (keyof RootStackParamList)[] = [
        "Home",
        "Wardrobe",
        "OutfitSuggestions",
        "Settings",
      ];
      const target = candidates.find((r) => navHasRoute(r));
      if (target) {
        rootResetTo(target);
        return;
      }
    }

    // As a last resort, do nothing (AuthGate / Onboarding will take over).
  }

  // =========================
  // Guest / Upgrade handlers
  // =========================

  const handleContinueAsGuest = async () => {
    try {
      setBusyAccountAction(true);
      await signInAsGuest();
      Alert.alert(
        "Guest Mode",
        "You’re now exploring as a guest. Upgrade anytime to sync across devices."
      );
      goToMainAppOrBack();
    } catch (e: any) {
      console.error("Guest sign-in failed:", e);
      Alert.alert("Guest Sign-In Failed", e?.message ?? String(e));
    } finally {
      setBusyAccountAction(false);
    }
  };

  const handleUpgradeEmail = async () => {
    if (!auth.currentUser?.isAnonymous) {
      Alert.alert(
        "Not in Guest Mode",
        "You’re already signed in with a full account."
      );
      return;
    }
    if (!email || !password) {
      Alert.alert(
        "Missing Info",
        "Enter email and password to upgrade your account."
      );
      return;
    }
    try {
      setBusyAccountAction(true);
      await linkWithEmailPassword(email.trim().toLowerCase(), password);
      Alert.alert(
        "Success",
        "Your account is upgraded. Your data stays with you."
      );
      goToMainAppOrBack();
    } catch (e: any) {
      console.error("Email upgrade failed:", e);
      Alert.alert("Upgrade Failed", e?.message ?? String(e));
    } finally {
      setBusyAccountAction(false);
    }
  };

  const handleUpgradeApple = async () => {
    if (Platform.OS !== "ios") {
      Alert.alert("Unavailable", "Sign in with Apple is available on iOS only.");
      return;
    }
    if (!auth.currentUser?.isAnonymous) {
      Alert.alert(
        "Not in Guest Mode",
        "You’re already signed in with a full account."
      );
      return;
    }
    try {
      setBusyAccountAction(true);
      const appleCred = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      const idToken = appleCred.identityToken;
      if (!idToken) throw new Error("Missing Apple identity token.");
      await linkWithApple(idToken, "");
      Alert.alert("Success", "Your account is upgraded with Apple.");
      goToMainAppOrBack();
    } catch (e: any) {
      if (e?.code === "ERR_CANCELED") return;
      console.error("Apple upgrade failed:", e);
      Alert.alert("Apple Upgrade Failed", e?.message ?? String(e));
    } finally {
      setBusyAccountAction(false);
    }
  };

  const handleUpgradeGoogle = async () => {
    if (!auth.currentUser?.isAnonymous) {
      Alert.alert(
        "Not in Guest Mode",
        "You’re already signed in with a full account."
      );
      return;
    }
    try {
      setBusyAccountAction(true);
      const result = await googlePromptAsync();
      if (result.type !== "success") {
        setBusyAccountAction(false);
        return;
      }
      const idToken = result.authentication?.idToken;
      const accessToken = result.authentication?.accessToken;
      if (!idToken) throw new Error("Missing Google idToken.");
      await linkWithGoogle(idToken, accessToken);
      Alert.alert("Success", "Your account is upgraded with Google.");
      goToMainAppOrBack();
    } catch (e: any) {
      console.error("Google upgrade failed:", e);
      Alert.alert("Google Upgrade Failed", e?.message ?? String(e));
    } finally {
      setBusyAccountAction(false);
    }
  };

  // =========================
  // Profile save / reset / delete
  // =========================

  const saveProfile = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      Alert.alert("Not signed in", "Please log in before saving your profile.");
      return;
    }
    if (!skinTone || !bodyType) {
      Alert.alert("Missing Info", "Please select both skin tone and body type.");
      return;
    }
    try {
      setSaving(true);
      const payload = {
        skinTone,
        bodyType,
        preferredStyles: Array.isArray(preferredStyles)
          ? preferredStyles
          : [],
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, "users", uid), payload, { merge: true });
      setProfile({ ...profile, ...payload }); // update context cache
      Alert.alert("Success", "Your profile has been saved.", [
        { text: "OK", onPress: () => (nav?.canGoBack?.() ? nav.goBack() : undefined) },
      ]);
    } catch (err: any) {
      console.error("Save profile failed:", err);
      Alert.alert("Error", "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSkinTone("");
    setBodyType("");
    setPreferredStyles([]);
    Alert.alert("Reset", "Your selections have been cleared.");
  };

  const handleDeleteAccount = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      Alert.alert("Error", "No user is currently signed in.");
      return;
    }
    try {
      await deleteDoc(doc(db, "users", uid));
      await deleteUser(auth.currentUser!);
      // No manual navigation needed: AuthGate will render <AuthStack /> after delete.
      Alert.alert("Account Deleted", "Your account has been removed.");
    } catch (error: any) {
      console.error("Delete account error:", error);
      Alert.alert("Error", "Re-authentication required before deletion.");
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      "Delete Your Account?",
      "This will permanently delete your account and all data.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: handleDeleteAccount },
      ]
    );
  };

  // ---------- Header ----------
  const Header = () => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: H_PAD,
        paddingTop: theme.spacing(1),
        paddingBottom: theme.spacing(1.5),
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: withAlpha(theme.colors.muted, 0.4),
        backgroundColor: theme.colors.white,
      }}
    >
      <TouchableOpacity
        onPress={() => nav.goBack()}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          marginRight: theme.spacing(1),
          backgroundColor: withAlpha(theme.colors.textSecondary, 0.08),
        }}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons
          name="arrow-back"
          size={22}
          color={theme.colors.textPrimary}
        />
      </TouchableOpacity>

      <View style={{ flex: 1 }}>
        <Text
          style={[
            theme.textStyles.h2,
            { color: theme.colors.textPrimary, fontWeight: "700" },
          ]}
        >
          Complete Your Style Profile
        </Text>
        <Text
          style={[
            theme.textStyles.small,
            { color: theme.colors.textSecondary, marginTop: 2 },
          ]}
        >
          Tailor picks to your tones & fit
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );

  // ---------- Loading ----------
  if (loadingProfile) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: theme.colors.background,
          alignItems: "center",
          justifyContent: "center",
        }}
        edges={["top", "left", "right"]}
      >
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  const user = auth.currentUser || null;
  const isGuest = !!user?.isAnonymous;
  const isSignedIn = !!user;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      edges={["top", "left", "right"]}
    >
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <Header />
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: H_PAD,
              paddingTop: theme.spacing(2),
              paddingBottom: theme.spacing(4),
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* ===================== */}
            {/* Account Section       */}
            {/* ===================== */}
            <View
              style={{
                padding: 14,
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.white,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: withAlpha(theme.colors.muted, 0.25),
                marginBottom: theme.spacing(2),
              }}
            >
              <Text
                style={[
                  theme.textStyles.h3,
                  {
                    fontWeight: "700",
                    color: theme.colors.textPrimary,
                    marginBottom: 6,
                  },
                ]}
              >
                Account
              </Text>

              {!isSignedIn ? (
                <>
                  <Text
                    style={[
                      theme.textStyles.small,
                      { color: theme.colors.textSecondary, marginBottom: 10 },
                    ]}
                  >
                    You’re not signed in. Continue as a guest to try the app
                    instantly, then upgrade anytime.
                  </Text>
                  <PrimaryButton
                    label={
                      busyAccountAction ? "Starting Guest Mode…" : "Continue as Guest"
                    }
                    onPress={handleContinueAsGuest}
                    disabled={busyAccountAction}
                  />
                </>
              ) : isGuest ? (
                <>
                  <Text
                    style={[
                      theme.textStyles.small,
                      { color: theme.colors.textSecondary, marginBottom: 10 },
                    ]}
                  >
                    You’re in{" "}
                    <Text
                      style={{
                        fontWeight: "700",
                        color: theme.colors.textPrimary,
                      }}
                    >
                      Guest Mode
                    </Text>
                    . Upgrade to keep your wardrobe synced across devices and
                    unlock purchases.
                  </Text>

                  {/* Email/password upgrade */}
                  <View style={{ gap: 8, marginBottom: 10 }}>
                    <TextInput
                      value={email}
                      onChangeText={setEmail}
                      placeholder="Email"
                      autoCapitalize="none"
                      keyboardType="email-address"
                      style={inputStyle(theme)}
                    />
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Password"
                      secureTextEntry
                      style={inputStyle(theme)}
                    />
                    <PrimaryButton
                      label={busyAccountAction ? "Upgrading…" : "Create Account (Email)"}
                      onPress={handleUpgradeEmail}
                      disabled={busyAccountAction}
                    />
                  </View>

                  {/* Apple (iOS only) */}
                  {Platform.OS === "ios" ? (
                    <AppleAuthentication.AppleAuthenticationButton
                      buttonType={
                        AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP
                      }
                      buttonStyle={
                        AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                      }
                      cornerRadius={10}
                      style={{ height: 48, marginBottom: 10 }}
                      onPress={handleUpgradeApple}
                    />
                  ) : null}

                  {/* Google */}
                  <TouchableOpacity
                    onPress={handleUpgradeGoogle}
                    disabled={busyAccountAction || !googleRequest}
                    activeOpacity={0.85}
                    style={[
                      {
                        height: 48,
                        borderRadius: 10,
                        backgroundColor: theme.colors.white,
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: withAlpha(theme.colors.muted, 0.25),
                      },
                      busyAccountAction && { opacity: 0.6 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Continue with Google"
                  >
                    <Text
                      style={[
                        theme.textStyles.button,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Continue with Google
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text
                    style={[
                      theme.textStyles.small,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    You’re signed in with a full account. You can update your
                    style profile below.
                  </Text>
                </>
              )}
            </View>

            {/* ===================== */}
            {/* Style Profile Section */}
            {/* ===================== */}
            {/* Skin Tone */}
            <Text
              style={[
                theme.textStyles.h3,
                {
                  color: theme.colors.textPrimary,
                  fontWeight: "600",
                  marginBottom: 6,
                },
              ]}
            >
              Skin Tone
            </Text>
            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: theme.radius.md,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: withAlpha(theme.colors.muted, 0.25),
                overflow: "hidden",
                marginBottom: theme.spacing(2),
              }}
            >
              <Picker
                selectedValue={skinTone}
                onValueChange={(val) => setSkinTone(val)}
                style={{ color: "#000", backgroundColor: "#fff" }}
                dropdownIconColor="#444"
                mode="dropdown"
              >
                <Picker.Item label="Select Skin Tone" value="" color="#666" />
                {SKIN_TONES.map((tone) => (
                  <Picker.Item key={tone} label={tone} value={tone} color="#000" />
                ))}
              </Picker>
            </View>

            {/* Body Type */}
            <Text
              style={[
                theme.textStyles.h3,
                {
                  color: theme.colors.textPrimary,
                  fontWeight: "600",
                  marginBottom: 6,
                },
              ]}
            >
              Body Type
            </Text>
            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: theme.radius.md,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: withAlpha(theme.colors.muted, 0.25),
                overflow: "hidden",
                marginBottom: theme.spacing(2),
              }}
            >
              <Picker
                selectedValue={bodyType}
                onValueChange={(val) => setBodyType(val)}
                style={{ color: "#000", backgroundColor: "#fff" }}
                dropdownIconColor="#444"
                mode="dropdown"
              >
                <Picker.Item label="Select Body Type" value="" color="#666" />
                {BODY_TYPES.map((type) => (
                  <Picker.Item key={type} label={type} value={type} color="#000" />
                ))}
              </Picker>
            </View>

            {/* Preferred Styles */}
            <View style={{ marginBottom: theme.spacing(1) }}>
              <Text
                style={[
                  theme.textStyles.h3,
                  { color: theme.colors.textPrimary, fontWeight: "600" },
                ]}
              >
                Preferred Styles
              </Text>
              <Text
                style={[
                  theme.textStyles.small,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Tap to select multiple
              </Text>
            </View>

            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: theme.spacing(2),
              }}
            >
              {STYLE_OPTIONS.map((style) => {
                const selected = preferredStyles.includes(style);
                return (
                  <TouchableOpacity
                    key={style}
                    onPress={() => toggleStyle(style)}
                    activeOpacity={0.9}
                    style={[
                      {
                        minHeight: 40,
                        paddingHorizontal: 14,
                        borderRadius: 20,
                        borderWidth: 1,
                        borderColor: theme.colors.primary,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: theme.colors.white,
                      },
                      selected && {
                        backgroundColor: theme.colors.primary,
                        borderColor: theme.colors.primary,
                      },
                      theme.shadow.sm,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={style}
                  >
                    <Text
                      style={[
                        theme.textStyles.small,
                        { fontWeight: "700", color: theme.colors.primary },
                        selected && { color: theme.colors.white },
                      ]}
                    >
                      {style}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Actions */}
            <View style={{ marginTop: theme.spacing(2), gap: 12 }}>
              <PrimaryButton
                label={saving ? "Saving…" : "Save Profile"}
                onPress={saveProfile}
                disabled={saving || !auth.currentUser?.uid}
              />
              <SecondaryButton label="Reset" onPress={handleReset} disabled={saving} />
              {/* Show delete only when fully signed in (avoid guest confusion) */}
              {!isGuest && isSignedIn ? (
                <DangerButton label="Delete My Account" onPress={confirmDelete} />
              ) : null}
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ---------- Reusable Buttons ----------
function PrimaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.primary,
          alignItems: "center",
          justifyContent: "center",
        },
        theme.shadow.md,
        disabled && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function SecondaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          borderRadius: theme.radius.lg,
          backgroundColor: withAlpha(theme.colors.muted, 0.08),
          alignItems: "center",
          justifyContent: "center",
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: withAlpha(theme.colors.muted, 0.25),
        },
        disabled && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.textPrimary }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function DangerButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.danger,
          alignItems: "center",
          justifyContent: "center",
        },
        theme.shadow.sm,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// ---------- tiny util ----------
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function inputStyle(theme: any) {
  return {
    height: 48,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: theme.colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: withAlpha(theme.colors.muted, 0.25),
    color: theme.colors.textPrimary,
  } as const;
}
