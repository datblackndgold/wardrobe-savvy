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
import { signInWithEmailAndPassword, signInAnonymously } from "firebase/auth";
import { auth } from "../firebase.ts";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { AuthStackParamList } from "../navigation/types.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import { images } from "../../assets/images.ts";

// ✅ Remember Me helpers
import { getRememberMe, setRememberMe } from "../utils/rememberMe.ts";

type LoginScreenNav = NativeStackNavigationProp<AuthStackParamList, "Login">;

export default function LoginScreen() {
  const t = useTheme();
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
      await signInWithEmailAndPassword(auth, e.toLowerCase(), password);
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
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Image source={images.logo} style={styles.logo} />

          <Text style={[t.textStyles.h1, { marginBottom: t.spacing(1), textAlign: "center", color: t.colors.textPrimary }]}>Welcome Back!</Text>
          <Text style={[t.textStyles.body, { marginBottom: t.spacing(3), textAlign: "center", color: t.colors.textSecondary }]}>Sign in to continue your wardrobe journey</Text>

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: t.colors.inputBackground,
                borderColor: t.colors.inputBorder,
                color: t.colors.textPrimary,
              }
            ]}
            placeholder="Email"
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            editable={!disabled}
            placeholderTextColor={t.colors.placeholder}
            textContentType="username"
            accessibilityLabel="Email"
            returnKeyType="next"
          />

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: t.colors.inputBackground,
                borderColor: t.colors.inputBorder,
                color: t.colors.textPrimary,
              }
            ]}
            placeholder="Password"
            secureTextEntry
            onChangeText={setPassword}
            value={password}
            editable={!disabled}
            placeholderTextColor={t.colors.placeholder}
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
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <View style={[
              styles.checkbox,
              { borderColor: rememberMe ? t.colors.primary : t.colors.muted },
              rememberMe && { backgroundColor: t.colors.infoBackground } // Using infoBackground as light primary substitute
            ]}>
              {rememberMe ? <View style={[styles.checkboxInner, { backgroundColor: t.colors.primary }]} /> : null}
            </View>
            <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>Keep me signed in</Text>
          </TouchableOpacity>

          <PrimaryButton
            title={submitting ? "Signing In..." : "Login"}
            onPress={handleLogin}
            disabled={disabled}
            style={{ marginBottom: t.spacing(1.5), width: "100%" }}
          />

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
            <Text style={[t.textStyles.body, { color: t.colors.primary, marginTop: t.spacing(1), textAlign: "center", textDecorationLine: "underline" }]}>Forgot password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate("Register")}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="Register"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            testID="registerLink"
            style={{ padding: 4 }}
          >
            <Text style={[t.textStyles.body, { marginTop: t.spacing(1.5), textAlign: "center", color: t.colors.textSecondary }]}>
              Don't have an account? <Text style={{ color: t.colors.primary, fontWeight: "700" }}>Register</Text>
            </Text>
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.dividerRow}>
            <View style={[styles.divider, { backgroundColor: t.colors.border }]} />
            <Text style={[styles.dividerText, { color: t.colors.muted }]}>or</Text>
            <View style={[styles.divider, { backgroundColor: t.colors.border }]} />
          </View>

          {/* Guest Mode Card */}
          <View style={[styles.guestCard, { borderColor: t.colors.info, backgroundColor: t.colors.infoBackground }]}>
            <Text style={[t.textStyles.h3, { color: t.colors.textPrimary, marginBottom: t.spacing(1) }]}>Try Wardrobe Savvy as a Guest</Text>
            <Text style={[t.textStyles.small, { color: t.colors.textSecondary }]}>
              No email required. Data stays on this device unless you create an account later. Some
              features and sync are limited in guest mode.
            </Text>

            <TouchableOpacity
              style={[
                styles.guestButton,
                { backgroundColor: t.colors.primary },
                guestSubmitting && { backgroundColor: t.colors.muted }
              ]}
              onPress={handleGuest}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel="Continue as Guest"
              testID="guestButton"
            >
              <Text style={t.textStyles.button}>
                {guestSubmitting ? "Starting..." : "Continue as Guest"}
              </Text>
            </TouchableOpacity>
          </View>

          {(submitting || guestSubmitting) && (
            <ActivityIndicator style={{ marginTop: 16 }} color={t.colors.primary} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const CHECKBOX_SIZE = 22;

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  logo: {
    width: 100,
    height: 100,
    resizeMode: "contain",
    alignSelf: "center",
    marginBottom: 16,
  },
  input: {
    width: "100%",
    height: 52,
    borderWidth: 1,
    marginBottom: 16,
    paddingHorizontal: 14,
    borderRadius: 10,
    fontSize: 16,
  },
  rememberRow: { flexDirection: "row", alignItems: "center", marginBottom: 14 },
  checkbox: {
    width: CHECKBOX_SIZE,
    height: CHECKBOX_SIZE,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  checkboxInner: {
    width: CHECKBOX_SIZE - 10,
    height: CHECKBOX_SIZE - 10,
    borderRadius: 4,
  },
  dividerRow: { flexDirection: "row", alignItems: "center", marginTop: 28, marginBottom: 16 },
  divider: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { marginHorizontal: 10, fontSize: 13 },
  guestCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  guestButton: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
});
