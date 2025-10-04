// src/utils/rememberMe.ts
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'rememberMe';

export async function setRememberMe(value: boolean) {
  await AsyncStorage.setItem(KEY, value ? '1' : '0');
}

export async function getRememberMe(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEY);
  // Default to true (most apps keep you signed in by default)
  return v === null ? true : v === '1';
}
