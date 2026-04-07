// src/utils/getOpenWeatherKey.ts
import Constants from "expo-constants";
import * as Updates from "expo-updates";

/**
 * Returns the OpenWeather API key regardless of runtime:
 * - Expo Go / dev builds: process.env / Constants.expoConfig.extra
 * - EAS production/internal builds: Updates.manifest.extra
 * - Legacy classic runtime: Constants.manifest.extra
 * - Guard: filters out unresolved placeholders like "$EXPO_PUBLIC_..."
 */
export function getOpenWeatherKey(): string | undefined {
  // 1) compile-time injected env var (EXPO_PUBLIC_…)
  const fromEnv = process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY;

  // 2) Expo Go / dev clients (new style)
  const fromExpoConfig = (Constants?.expoConfig?.extra as any)?.EXPO_PUBLIC_OPENWEATHER_API_KEY;

  // 3) EAS production/internal builds (via expo-updates)
  const fromUpdates = (Updates as any)?.manifest?.extra?.EXPO_PUBLIC_OPENWEATHER_API_KEY;

  // 4) Legacy manifest (older Expo runtime)
  const fromManifest = (Constants as any)?.manifest?.extra?.EXPO_PUBLIC_OPENWEATHER_API_KEY;

  const key = fromEnv || fromExpoConfig || fromUpdates || fromManifest;

  // ❌ Guard against placeholders being passed literally
  if (key && /^\$EXPO_PUBLIC_/.test(key)) {
    console.warn(
      "[WS] OpenWeather API key is unresolved placeholder:",
      key
    );
    return undefined;
  }

  return key;
}
