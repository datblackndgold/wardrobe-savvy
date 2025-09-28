// src/screens/ForgotPasswordScreen.tsx
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../firebase.ts";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import type { AuthStackParamList } from "../navigation/types.ts";

function isValidEmail(email: string) {
  // lightweight validation — good enough for client-side checks
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

type RP = RouteProp<AuthStackParamList, "ForgotPassword">;

export default function ForgotPasswordScreen() {
  const navigation = useNavigation();
  const route = useRoute<RP>();

  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Prefill from LoginScreen if provided
  useEffect(() => {
    if (route.params?.presetEmail) {
      setEmail(route.params.presetEmail);
    }
  }, [route.params?.presetEmail]);

  const handleReset = async () => {
    if (submitting) return; // prevent double tap
    const trimmed = email.trim();

    if (!trimmed) {
      Alert.alert("Missing Email", "Please enter your email address.");
      return;
    }
    if (!isValidEmail(trimmed)) {
      Alert.alert("Invalid Email", "Please enter a valid email address.");
      return;
    }

    try {
      setSubmitting(true);
      await sendPasswordResetEmail(auth, trimmed.toLowerCase());
      Alert.alert("Check your email", "A password reset link has been sent.", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    } catch (err: any) {
      const code = err?.code || "";
      let message =
        err?.message || "Failed to send reset email. Please try again.";
      if (code === "auth/invalid-email") message = "That email address looks invalid.";
      if (code === "auth/user-not-found")
        message = "No account found for that email.";
      if (code === "auth/too-many-requests")
        message = "Too many attempts. Please try again later.";
      Alert.alert("Error", message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1 }}
    >
      <View style={styles.container}>
        {/* Floating Back Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          testID="backButton"
        >
          <Ionicons name="arrow-back" size={28} color="#222" />
        </TouchableOpacity>

        <View style={{ paddingTop: 36 }}>
          <Text style={styles.title}>Forgot Password</Text>
          <Text style={styles.subtitle}>
            Enter your email below and we’ll send you a reset link.
          </Text>

          <TextInput
            style={styles.input}
            placeholder="Email address"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
            editable={!submitting}
            placeholderTextColor="#999"
            returnKeyType="send"
            onSubmitEditing={!submitting ? handleReset : undefined}
            accessibilityLabel="Email address"
            testID="emailInput"
          />

          <TouchableOpacity
            style={[styles.button, submitting && styles.buttonDisabled]}
            onPress={handleReset}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Send password reset link"
            testID="sendResetButton"
          >
            <Text style={styles.buttonText}>
              {submitting ? "Sending..." : "Send Reset Link"}
            </Text>
          </TouchableOpacity>

          {submitting && (
            <ActivityIndicator
              size="small"
              color="#3887fd"
              style={{ marginTop: 14 }}
            />
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    paddingHorizontal: 24,
    justifyContent: "center",
  },
  backButton: {
    position: "absolute",
    top: 12,
    left: 5,
    zIndex: 20,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
  title: {
    fontSize: 26,
    fontWeight: "bold",
    marginBottom: 12,
    textAlign: "center",
    color: "#222",
  },
  subtitle: {
    fontSize: 16,
    color: "#555",
    marginBottom: 24,
    textAlign: "center",
  },
  input: {
    height: 52,
    backgroundColor: "#f2f2f2",
    borderRadius: 10,
    paddingHorizontal: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: "#ddd",
    marginBottom: 16,
  },
  button: {
    backgroundColor: "#3887fd",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  buttonDisabled: {
    backgroundColor: "#9dc8fd",
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
});
