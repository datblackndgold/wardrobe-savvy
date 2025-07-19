import React, { useState } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { auth } from '../firebase.ts';
import { createUserWithEmailAndPassword } from 'firebase/auth/cordova';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types.ts';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Register'>;

export default function RegisterScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const navigation = useNavigation<Nav>();

  const handleRegister = async () => {
    if (!email || !password) {
      Alert.alert('Missing Fields', 'Please enter both email and password.');
      return;
    }
    try {
      setSubmitting(true);
      await createUserWithEmailAndPassword(auth, email, password);
    } catch (error: any) {
      Alert.alert('Registration Error', error.message || 'Failed to register.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.container}>
        {/* Splash art banner */}
        <View style={styles.bannerContainer}>
          <Image source={require('../../assets/splash-art.png')} style={styles.bannerImage} />
          <View style={styles.overlay}>
            <Text style={styles.overlayTitle}>Join Wardrobe Savvy</Text>
            <Text style={styles.overlaySubtitle}>Where AI meets your style ✨</Text>
          </View>
        </View>

        {/* Form */}
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor="#999"
            autoCapitalize="none"
            keyboardType="email-address"
            onChangeText={setEmail}
            value={email}
            editable={!submitting}
          />

          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor="#999"
            secureTextEntry
            onChangeText={setPassword}
            value={password}
            editable={!submitting}
          />

          <TouchableOpacity
            style={[styles.button, submitting && styles.buttonDisabled]}
            onPress={handleRegister}
            disabled={submitting}
          >
            <Text style={styles.buttonText}>
              {submitting ? 'Registering...' : 'Register'}
            </Text>
          </TouchableOpacity>

          {submitting && (
            <ActivityIndicator size="small" color="#3887fd" style={{ marginTop: 12 }} />
          )}

          <TouchableOpacity
            onPress={() => navigation.navigate('Login' as never)}
            style={styles.linkWrapper}
          >
            <Text style={styles.linkAlt}>
              Already have an account?{' '}
              <Text style={styles.linkText}>Login</Text>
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
    backgroundColor: '#fff',
    paddingBottom: 40,
  },
  bannerContainer: {
    width: '100%',
    height: 180,
    position: 'relative',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  overlay: {
    position: 'absolute',
    bottom: 14,
    left: 20,
  },
  overlayTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#fff',
  },
  overlaySubtitle: {
    fontSize: 14,
    color: '#fff',
    marginTop: 4,
  },
  form: {
    paddingHorizontal: 24,
    paddingTop: 30,
  },
  input: {
    height: 52,
    backgroundColor: '#f2f2f2',
    borderRadius: 10,
    paddingHorizontal: 16,
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  button: {
    backgroundColor: '#3887fd',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  buttonDisabled: {
    backgroundColor: '#8cbefc',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  linkWrapper: {
    marginTop: 24,
    alignSelf: 'center',
  },
  linkAlt: {
    fontSize: 15,
    color: '#444',
  },
  linkText: {
    color: '#3887fd',
    fontWeight: 'bold',
  },
});
