// src/utils/storage.ts
import AsyncStorageModule from "@react-native-async-storage/async-storage";

/**
 * Minimal typed surface for AsyncStorage that our app uses.
 */
type StorageAPI = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const AsyncStorage = AsyncStorageModule as unknown as StorageAPI;

/**
 * Save any JSON-serializable value to storage.
 * @param key Storage key
 * @param value Any serializable value
 */
export async function saveObject<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[Storage] Failed to save key "${key}":`, err);
  }
}

/**
 * Load a JSON-serialized object from storage.
 * @param key Storage key
 * @param fallback Default value if nothing is stored or parsing fails
 */
export async function loadObject<T>(key: string, fallback: T): Promise<T> {
  try {
    const stored = await AsyncStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch (err) {
    console.warn(`[Storage] Failed to load key "${key}":`, err);
    return fallback;
  }
}

/**
 * Remove a value from storage.
 * @param key Storage key
 */
export async function removeItem(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch (err) {
    console.warn(`[Storage] Failed to remove key "${key}":`, err);
  }
}

export default AsyncStorage;
