declare module 'firebase/auth/react-native' {
  import type { Persistence } from 'firebase/auth';

  // React Native helper for AsyncStorage-backed persistence
  export function getReactNativePersistence(storage: unknown): Persistence;
}
