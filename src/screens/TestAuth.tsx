import React, { useEffect } from 'react';
import { View, Text } from 'react-native';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';

export default function TestAuth() {
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      console.log('USER STATUS:', user ? 'Logged In' : 'Logged Out');
    });
    return unsub;
  }, []);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Text>Testing Firebase Auth...</Text>
    </View>
  );
}
