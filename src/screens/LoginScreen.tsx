// src/screens/LoginScreen.tsx
import React, { useState } from 'react';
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
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signInWithEmailAndPassword } from 'firebase/auth'; // ✅ correct import
import { auth } from '../firebase.ts';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types.ts';
import { images } from '../../assets/images.ts';

type LoginScreenNav = NativeStackNavigationProp<RootStackParamList, 'Auth'>;

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigation = useNavigation<LoginScreenNav>();

  const handleLogin = async () => {
    const e = email.trim();
    if (!e || !password) {
      Alert.alert('Missing Info', 'Please enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, e, password);
      // Navigation is usually handled by an auth state listener at app root.
    } catch (error: any) {
      // Show a cleaner message for common Firebase auth errors
      const code = error?.code || '';
      const msg =
        code === 'auth/invalid-email'
          ? 'That email address looks invalid.'
          : code === 'auth/user-disabled'
          ? 'This account has been disabled.'
          : code === 'auth/user-not-found' || code === 'auth/wrong-password'
          ? 'Incorrect email or password.'
          : error?.message || 'Login failed. Please try again.';
      Alert.alert('Login Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.select({ ios: 'padding', android: undefined })}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <Image source={images.logo} style={styles.logo} />

          <Text style={styles.header}>Welcome Back!</Text>
          <Text style={styles.subheader}>Sign in to continue your wardrobe journey</Text>

          <TextInput
            style={styles.input}
            placeholder="Email"
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            editable={!submitting}
            placeholderTextColor="#aaa"
            textContentType="username"
            accessibilityLabel="Email"
          />

          <TextInput
            style={styles.input}
            placeholder="Password"
            secureTextEntry
            onChangeText={setPassword}
            value={password}
            editable={!submitting}
            placeholderTextColor="#aaa"
            textContentType="password"
            accessibilityLabel="Password"
          />

          <TouchableOpacity
            style={[styles.button, submitting && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Login"
          >
            <Text style={styles.buttonText}>
              {submitting ? 'Signing In...' : 'Login'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate('ForgotPassword')}
            disabled={submitting}
          >
            <Text style={styles.link}>Forgot password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate('Register')}
            disabled={submitting}
          >
            <Text style={styles.linkAlt}>Don't have an account? Register</Text>
          </TouchableOpacity>

          {submitting && (
            <ActivityIndicator style={{ marginTop: 16 }} color="#3887fd" />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#fff',
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  logo: {
    width: 100,
    height: 100,
    resizeMode: 'contain',
    alignSelf: 'center',
    marginBottom: 16,
  },
  header: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 8,
  },
  subheader: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  input: {
    width: '100%',
    height: 52,
    borderWidth: 1,
    borderColor: '#ccc',
    marginBottom: 16,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#f9f9f9',
    fontSize: 16,
    color: '#000',
  },
  button: {
    backgroundColor: '#3887fd',
    paddingVertical: 14,
    borderRadius: 10,
    width: '100%',
    alignItems: 'center',
    marginBottom: 18,
  },
  buttonDisabled: {
    backgroundColor: '#9dc8fd',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  link: {
    fontSize: 15,
    color: '#3887fd',
    marginTop: 6,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  linkAlt: {
    fontSize: 14,
    color: '#555',
    marginTop: 12,
    textAlign: 'center',
  },
});
