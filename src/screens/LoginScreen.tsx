// src/screens/LoginScreen.tsx
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  signInWithEmailAndPassword,
  signInAnonymously,
  signInWithCredential,
  GoogleAuthProvider,
} from "firebase/auth";
import { auth } from "../firebase.ts";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { AuthStackParamList } from "../navigation/types.ts";
import { images } from "../../assets/images.ts";

// Google sign-in (Expo AuthSession)
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import Constants from "expo-constants";

WebBrowser.maybeCompleteAuthSession();

type LoginScreenNav = NativeStackNavigationProp<AuthStackParamList, "Login">;

export default function LoginScreen() {
  const navigation = useNavigation<LoginScreenNav>();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [guestSubmitting, setGuestSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  // Read OAuth client IDs from app.config.js -> extra
  const extra: any = Constants?.expoConfig?.extra ?? {};

  // ---- IMPORTANT ------------------------------------------------------------
  // Force the Expo proxy redirect explicitly so Google never sees exp:// or http://
  // Make sure this EXACT URL is in your Google Web Client’s Authorized redirect URIs.
  const redirectUri = "https://auth.expo.io/@bresolus/wardrobe-savvy";
  // ---------------------------------------------------------------------------

  // Prefer platform-specific client IDs; fall back to a single client if provided
  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId:
      extra?.GOOGLE_EXPO_CLIENT_ID ||
      extra?.GOOGLE_ANDROID_CLIENT_ID ||
      extra?.GOOGLE_IOS_CLIENT_ID ||
      extra?.GOOGLE_WEB_CLIENT_ID,
    iosClientId: extra?.GOOGLE_IOS_CLIENT_ID,
    androidClientId: extra?.GOOGLE_ANDROID_CLIENT_ID,
    webClientId: extra?.GOOGLE_WEB_CLIENT_ID,
    scopes: ["openid", "email", "profile"],
    redirectUri, // <<< critical: ensures HTTPS proxy redirect
  });

  // Handle Google response -> sign into Firebase
  useEffect(() => {
    (async () => {
      if (response?.type !== "success") return;
      try {
        setGoogleSubmitting(true);

        // Support both shapes the provider can return
        const idToken =
          response.authentication?.idToken || (response.params as any)?.id_token;
        const accessToken =
          response.authentication?.accessToken ||
          (response.params as any)?.access_token;

        if (!idToken) throw new Error("No Google ID token returned.");

        const credential = GoogleAuthProvider.credential(idToken, accessToken);
        await signInWithCredential(auth, credential);
      } catch (e: any) {
        Alert.alert("Google Sign-in Failed", e?.message || "Please try again.");
      } finally {
        setGoogleSubmitting(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  const handleLogin = async () => {
    if (submitting) return; // prevent double-tap
    const e = email.trim();
    if (!e || !password) {
      Alert.alert("Missing Info", "Please enter both email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, e, password);
    } catch (error: any) {
      const code = error?.code || "";
      const msg =
        code === "auth/invalid-email"
          ? "That email address looks invalid."
          : code === "auth/user-disabled"
          ? "This account has been disabled."
          : code === "auth/user-not-found" || code === "auth/wrong-password"
          ? "Incorrect email or password."
          : error?.message || "Login failed. Please try again.";
      Alert.alert("Login Failed", msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuest = async () => {
    if (guestSubmitting) return;
    setGuestSubmitting(true);
    try {
      await signInAnonymously(auth);
    } catch (error: any) {
      Alert.alert("Guest Sign-in Failed", error?.message || "Please try again.");
    } finally {
      setGuestSubmitting(false);
    }
  };

  const handleGooglePress = async () => {
    if (!request || googleSubmitting) {
      Alert.alert("Google Sign-in Not Ready", "Please try again in a moment.");
      return;
    }
    try {
      setGoogleSubmitting(true);
      // Redirect is already forced via redirectUri.
      await promptAsync();
    } finally {
      // spinner stops in the effect after response arrives
    }
  };

  const disabled = submitting || guestSubmitting || googleSubmitting;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <Image source={images.logo} style={styles.logo} />

          <Text style={styles.header}>Welcome Back!</Text>
          <Text style={styles.subheader}>
            Sign in to continue your wardrobe journey
          </Text>

          <TextInput
            style={styles.input}
            placeholder="Email"
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            editable={!disabled}
            placeholderTextColor="#aaa"
            textContentType="username"
            accessibilityLabel="Email"
            returnKeyType="next"
          />

          <TextInput
            style={styles.input}
            placeholder="Password"
            secureTextEntry
            onChangeText={setPassword}
            value={password}
            editable={!disabled}
            placeholderTextColor="#aaa"
            textContentType="password"
            accessibilityLabel="Password"
            returnKeyType="go"
            onSubmitEditing={!disabled ? handleLogin : undefined}
          />

          <TouchableOpacity
            style={[styles.button, disabled && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="Login"
            testID="loginButton"
          >
            <Text style={styles.buttonText}>
              {submitting ? "Signing In..." : "Login"}
            </Text>
          </TouchableOpacity>

          {/* Google Sign-in */}
          <TouchableOpacity
            style={[
              styles.googleButton,
              (disabled || !request) && styles.googleButtonDisabled,
            ]}
            onPress={handleGooglePress}
            disabled={disabled || !request}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            testID="googleButton"
          >
            <Text style={styles.googleButtonText}>
              {googleSubmitting ? "Connecting…" : "Continue with Google"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              navigation.navigate("ForgotPassword", {
                presetEmail: email.trim() || undefined,
              })
            }
            disabled={disabled}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Forgot password"
            testID="forgotPasswordLink"
          >
            <Text style={styles.link}>Forgot password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate("Register")}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="Register"
            testID="registerLink"
          >
            <Text style={styles.linkAlt}>Don't have an account? Register</Text>
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.divider} />
          </View>

          {/* Guest Mode Card */}
          <View style={styles.guestCard}>
            <Text style={styles.guestTitle}>Try Wardrobe Savvy as a Guest</Text>
            <Text style={styles.guestBody}>
              No email required. Data stays on this device unless you create an
              account later. Some features and sync are limited in guest mode.
            </Text>

            <TouchableOpacity
              style={[
                styles.guestButton,
                guestSubmitting && styles.guestButtonDisabled,
              ]}
              onPress={handleGuest}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel="Continue as Guest"
              testID="guestButton"
            >
              <Text style={styles.guestButtonText}>
                {guestSubmitting ? "Starting..." : "Continue as Guest"}
              </Text>
            </TouchableOpacity>
          </View>

          {(submitting || guestSubmitting || googleSubmitting) && (
            <ActivityIndicator style={{ marginTop: 16 }} color="#3887fd" />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  container: { flexGrow: 1, justifyContent: "center", padding: 24, backgroundColor: "#fff" },
  logo: { width: 100, height: 100, resizeMode: "contain", alignSelf: "center", marginBottom: 16 },
  header: { fontSize: 26, fontWeight: "bold", color: "#333", textAlign: "center", marginBottom: 8 },
  subheader: { fontSize: 15, color: "#666", textAlign: "center", marginBottom: 24 },
  input: {
    width: "100%",
    height: 52,
    borderWidth: 1,
    borderColor: "#ccc",
    marginBottom: 16,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#f9f9f9",
    fontSize: 16,
    color: "#000",
  },
  button: {
    backgroundColor: "#3887fd",
    paddingVertical: 14,
    borderRadius: 10,
    width: "100%",
    alignItems: "center",
    marginBottom: 12,
  },
  buttonDisabled: { backgroundColor: "#9dc8fd" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  googleButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dadce0",
    paddingVertical: 12,
    borderRadius: 10,
    width: "100%",
    alignItems: "center",
    marginBottom: 18,
  },
  googleButtonDisabled: { opacity: 0.6 },
  googleButtonText: { color: "#1a73e8", fontSize: 16, fontWeight: "600" },
  link: { fontSize: 15, color: "#3887fd", marginTop: 6, textAlign: "center", textDecorationLine: "underline" },
  linkAlt: { fontSize: 14, color: "#555", marginTop: 12, textAlign: "center" },
  dividerRow: { flexDirection: "row", alignItems: "center", marginTop: 28, marginBottom: 16 },
  divider: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: "#ddd" },
  dividerText: { marginHorizontal: 10, color: "#888", fontSize: 13 },
  guestCard: { borderWidth: 1, borderColor: "#cfe0ff", backgroundColor: "#f5f9ff", borderRadius: 12, padding: 14 },
  guestTitle: { fontSize: 16, fontWeight: "700", color: "#1c3d99", marginBottom: 6 },
  guestBody: { fontSize: 13, color: "#4b5b82" },
  guestButton: { marginTop: 12, paddingVertical: 12, borderRadius: 10, alignItems: "center", backgroundColor: "#2d6bff" },
  guestButtonDisabled: { backgroundColor: "#99b7ff" },
  guestButtonText: { color: "#fff", fontWeight: "700", fontSize: 15 },
});
