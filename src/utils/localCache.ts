// src/utils/localCache.ts

import AsyncStorageModule from '@react-native-async-storage/async-storage';
// @ts-ignore
const AsyncStorage = AsyncStorageModule.default ?? AsyncStorageModule;
import { WardrobeItem } from './matching.js';

const CACHE_KEY = 'WARDROBE_CACHE';

export async function saveWardrobeCache(items: WardrobeItem[]): Promise<void> {
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(items));
}

export async function loadWardrobeCache(): Promise<WardrobeItem[]> {
  const json = await AsyncStorage.getItem(CACHE_KEY);
  return json ? JSON.parse(json) : [];
}
