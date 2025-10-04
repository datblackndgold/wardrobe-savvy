// src/screens/LoginScreen.tsx
import React, { useEffect, useRef, useState } from "react";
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
} from "firebase/auth";
import { auth } from "../firebase.ts";
import {
  useNavigation,
  useFocusEffect,
} from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { AuthStackParamList } from "../navigation/types.ts";
import { images } from "../../assets/images.ts";

// ✅ Remember Me helpers
import { getRememberMe, setRememberMe } from "../utils/rememberMe.ts";

type LoginScreenNav = NativeStackNavigationProp<AuthStackParamList, "Login">;

export default function LoginScreen() {
  const navigation = useNavigation<LoginScreenNav>();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [guestSubmitting, setGuestSubmitting] = useState(false);

  // ✅ Remember Me state (default true; we hydrate it on mount)
  const [rememberMe, setRememberMeState] = useState<boolean>(true);

  // mounted ref to avoid setting state after unmount
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Hydrate the Remember Me toggle on mount
  useEffect(() => {
    (async () => {
      try {
        const pref = await getRememberMe();
        if (mounted.current) setRememberMeState(pref);
      } catch {
        if (mounted.current) setRememberMeState(true);
      }
    })();
  }, []);

  // Always clear loading flags when the screen is focused/blurred.
  useFocusEffect(
    React.useCallback(() => {
      // on focus
      setSubmitting(false);
      setGuestSubmitting(false);
      return () => {
        // on blur
        setSubmitting(false);
        setGuestSubmitting(false);
      };
    }, [])
  );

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
      // ✅ Persist the user's preference for Remember Me
      await setRememberMe(rememberMe);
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
      if (mounted.current) setSubmitting(false);
    }
  };

  const handleGuest = async () => {
    if (guestSubmitting) return;
    setGuestSubmitting(true);
    try {
      await signInAnonymously(auth);
      // ✅ Persist the user's preference for Remember Me for guest sessions too
      await setRememberMe(rememberMe);
    } catch (error: any) {
      Alert.alert("Guest Sign-in Failed", error?.message || "Please try again.");
    } finally {
      if (mounted.current) setGuestSubmitting(false);
    }
  };

  // Only reflect local loading flags now (no googleBusy)
  const disabled = submitting || guestSubmitting;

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

          {/* ✅ Remember Me Row */}
          <TouchableOpacity
            style={styles.rememberRow}
            onPress={() => setRememberMeState((v) => !v)}
            disabled={disabled}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: rememberMe }}
            accessibilityLabel="Keep me signed in"
            testID="rememberMeToggle"
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
              {rememberMe ? <View style={styles.checkboxInner} /> : null}
            </View>
            <Text style={styles.rememberText}>Keep me signed in</Text>
          </TouchableOpacity>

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

          {/* Forgot / Register */}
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

          {(submitting || guestSubmitting) && (
            <ActivityIndicator style={{ marginTop: 16 }} color="#3887fd" />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const CHECKBOX_SIZE = 22;

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#fff",
  },
  logo: {
    width: 100,
    height: 100,
    resizeMode: "contain",
    alignSelf: "center",
    marginBottom: 16,
  },
  header: {
    fontSize: 26,
    fontWeight: "bold",
    color: "#333",
    textAlign: "center",
    marginBottom: 8,
  },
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

  // ✅ Remember Me styles
  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  checkbox: {
    width: CHECKBOX_SIZE,
    height: CHECKBOX_SIZE,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#999",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    backgroundColor: "#fff",
  },
  checkboxChecked: {
    borderColor: "#3887fd",
    backgroundColor: "#e7f0ff",
  },
  checkboxInner: {
    width: CHECKBOX_SIZE - 10,
    height: CHECKBOX_SIZE - 10,
    borderRadius: 4,
    backgroundColor: "#3887fd",
  },
  rememberText: { fontSize: 15, color: "#222" },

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
  link: {
    fontSize: 15,
    color: "#3887fd",
    marginTop: 6,
    textAlign: "center",
    textDecorationLine: "underline",
  },
  linkAlt: { fontSize: 14, color: "#555", marginTop: 12, textAlign: "center" },
  dividerRow: { flexDirection: "row", alignItems: "center", marginTop: 28, marginBottom: 16 },
  divider: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: "#ddd" },
  dividerText: { marginHorizontal: 10, color: "#888", fontSize: 13 },
  guestCard: {
    borderWidth: 1,
    borderColor: "#cfe0ff",
    backgroundColor: "#f5f9ff",
    borderRadius: 12,
    padding: 14,
  },
  guestTitle: { fontSize: 16, fontWeight: "700", color: "#1c3d99", marginBottom: 6 },
  guestBody: { fontSize: 13, color: "#4b5b82" },
  guestButton: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#2d6bff",
  },
  guestButtonDisabled: { backgroundColor: "#99b7ff" },
  guestButtonText: { color: "#fff", fontWeight: "700", fontSize: 15 },
});
