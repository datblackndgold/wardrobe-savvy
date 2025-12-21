import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { auth } from '../firebase.ts';
import { onAuthStateChanged, User } from 'firebase/auth';
import { useTheme } from '../context/ThemeContext.tsx';

export default function TestAuth() {
  const t = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      console.log('USER STATUS:', user ? '✅ Logged In' : '🚫 Logged Out');
      setUser(user);
      setChecking(false);
    });
    return unsubscribe;
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: t.colors.background }]}>
      {checking ? (
        <>
          <ActivityIndicator size="large" color={t.colors.primary} />
          <Text style={[styles.text, { color: t.colors.textPrimary }]}>Checking auth status...</Text>
        </>
      ) : (
        <Text style={[styles.text, { color: t.colors.textPrimary }]}>
          {user ? `👤 Logged in as: ${user.email}` : '🔐 User is not logged in.'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  text: {
    marginTop: 16,
    fontSize: 16,
  },
});
