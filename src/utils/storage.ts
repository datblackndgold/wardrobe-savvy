// src/utils/storage.ts
import AsyncStorageModule from '@react-native-async-storage/async-storage';

// Cast to a minimal, typed surface we use in the app
type StorageAPI = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const AsyncStorage = AsyncStorageModule as unknown as StorageAPI;
export default AsyncStorage;
