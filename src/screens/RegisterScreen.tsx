// src/screens/RegisterScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
  ScrollView,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { auth } from "../firebase.ts";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { AuthStackParamList } from "../navigation/types.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import { images } from "../../assets/images.ts";

type Nav = NativeStackNavigationProp<AuthStackParamList, "Register">;

export default function RegisterScreen() {
  const t = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const navigation = useNavigation<Nav>();

  const handleRegister = async () => {
    if (!email || !password) {
      Alert.alert("Missing Fields", "Please enter both email and password.");
      return;
    }
    try {
      setSubmitting(true);
      await createUserWithEmailAndPassword(auth, email.trim(), password);
      // On success, auth state changes -> AuthGate will swap to root stack.
    } catch (error: any) {
      Alert.alert("Registration Error", error?.message || "Failed to register.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Image source={images.logo} style={styles.logo} />
        <Text style={[t.textStyles.h1, { marginBottom: 4, textAlign: "center", color: t.colors.textPrimary }]}>Join Wardrobe Savvy</Text>
        <Text style={[t.textStyles.body, { marginBottom: 24, textAlign: "center", color: t.colors.textSecondary }]}>Where AI meets your style ✨</Text>

        <View style={styles.form}>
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
            placeholderTextColor={t.colors.placeholder}
            autoCapitalize="none"
            keyboardType="email-address"
            onChangeText={setEmail}
            value={email}
            editable={!submitting}
            autoCorrect={false}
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
            placeholderTextColor={t.colors.placeholder}
            secureTextEntry
            onChangeText={setPassword}
            value={password}
            editable={!submitting}
          />

          <PrimaryButton
            title={submitting ? "Registering..." : "Register"}
            onPress={handleRegister}
            disabled={submitting}
            style={{ marginTop: 6 }}
          />

          {submitting && (
            <ActivityIndicator size="small" color={t.colors.primary} style={{ marginTop: 12 }} />
          )}

          <TouchableOpacity
            onPress={() => navigation.navigate("Login")}
            style={styles.linkWrapper}
            accessibilityRole="button"
            accessibilityLabel="Go to login"
          >
            <Text style={[t.textStyles.body, { color: t.colors.textSecondary }]}>
              Already have an account? <Text style={{ color: t.colors.primary, fontWeight: "700" }}>Login</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingBottom: 40,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  logo: {
    width: 100,
    height: 100,
    resizeMode: "contain",
    marginTop: 40,
    marginBottom: 12,
  },
  form: {
    width: "100%",
  },
  input: {
    height: 52,
    borderRadius: 10,
    paddingHorizontal: 16,
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
  },
  linkWrapper: {
    marginTop: 24,
    alignSelf: "center",
  },
});
