import 'dotenv/config';

export default {
  expo: {
    name: "wardrobe-savvy",
    slug: "wardrobe-savvy",
    version: "1.1.12",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,

    // OTA updates runtime version (requires expo-updates)
    runtimeVersion: { policy: "appVersion" },

    // EAS Update configuration (required for `eas update`)
    updates: {
      url: "https://u.expo.dev/344b8eee-6f5e-428b-b32e-ccf851778539",
      // Optional helpers while testing OTA:
      // checkAutomatically: "ON_LOAD",
      // fallbackToCacheTimeout: 0
    },

    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff"
    },

    // Minimal plugin (Android BILLING only; no iOS entitlements)
    plugins: ["./plugins/withPurchases.cjs"],

    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.bresolus.wardrobesavvy",
      infoPlist: {
        NSCameraUsageDescription: "This app uses the camera to let you add clothes to your wardrobe.",
        NSPhotoLibraryUsageDescription: "This app needs access to your photo library to upload outfit photos.",
        ITSAppUsesNonExemptEncryption: false
      }
    },

    android: {
      package: "com.bresolus.wardrobesavvy",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff"
      },
      edgeToEdgeEnabled: true
    },

    web: { favicon: "./assets/favicon.png" },

    extra: {
      OPENAI_API_KEY: process.env.EXPO_PUBLIC_OPENAI_API_KEY,
      GOOGLE_VISION_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY,
      ENV: process.env.EXPO_PUBLIC_ENV || "development",
      eas: { projectId: "344b8eee-6f5e-428b-b32e-ccf851778539" }
    }
  }
};
