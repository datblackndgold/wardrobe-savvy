// app.config.js
import "dotenv/config";

/**
 * Wardrobe Savvy — Expo App Config (JS)
 * - Deep links via custom scheme `wardrobesavvy`
 * - Env via EXPO_PUBLIC_* variables
 * - Remote versioning for build numbers (EAS manages versionCode/buildNumber)
 * - Includes x86_64 ABI to preserve tester upgrade paths on Play
 *
 * SECURITY NOTE:
 * - DO NOT put secret API keys in `extra`.
 * - Anything in `extra` is bundled into the app binary and can be extracted.
 */

export default {
  expo: {
    name: "wardrobe-savvy",
    slug: "wardrobe-savvy",
    owner: "bresolus",

    // User-facing version shown in stores; bump when you ship a new release
    version: "1.3.1",

    // EAS Updates runtimeVersion tied to app version
    runtimeVersion: { policy: "appVersion" },

    ios: {
      // buildNumber managed remotely (do not set here)
      supportsTablet: true,
      bundleIdentifier: "com.bresolus.wardrobesavvy",
      usesAppleSignIn: true,
      googleServicesFile:
        process.env.GOOGLE_SERVICES_PLIST || "./GoogleService-Info.plist",
      infoPlist: {
        NSCameraUsageDescription:
          "This app uses the camera to let you add clothes to your wardrobe.",
        NSPhotoLibraryUsageDescription:
          "This app needs access to your photo library to upload outfit photos.",
        NSPhotoLibraryAddUsageDescription:
          "This app saves captured or edited photos to your library.",
        NSLocationWhenInUseUsageDescription:
          "Wardrobe Savvy uses your location to fetch weather and suggest appropriate outfits.",
        ITSAppUsesNonExemptEncryption: false,
      },
    },

    android: {
      // versionCode managed remotely (do not set here)
      package: "com.bresolus.wardrobesavvy",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff",
      },
      edgeToEdgeEnabled: true,
      googleServicesFile:
        process.env.GOOGLE_SERVICES_JSON || "./google-services.json",
      permissions: [
        "INTERNET",
        "CAMERA",
        "android.permission.READ_MEDIA_IMAGES",
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
        "POST_NOTIFICATIONS",
      ],
      intentFilters: [
        {
          action: "VIEW",
          data: [{ scheme: "wardrobesavvy" }],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },

    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,

    // Deep links like wardrobesavvy://suggestions
    scheme: "wardrobesavvy",

    // Smaller/faster installs
    assetBundlePatterns: ["**/*"],

    // EAS Updates channel
    updates: {
      url: "https://u.expo.dev/344b8eee-6f5e-428b-b32e-ccf851778539",
    },

    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff",
    },

    plugins: [
      // RevenueCat plugin
      "./plugins/withPurchases.cjs",

      // Image Picker (permission strings)
      [
        "expo-image-picker",
        {
          photosPermission:
            "This app needs access to your photo library to upload and manage wardrobe photos.",
          cameraPermission:
            "This app uses the camera to let you add clothes to your wardrobe.",
          savePhotosPermission:
            "Allow Wardrobe Savvy to save photos to your library.",
        },
      ],

      // Notifications (required for native push)
      "expo-notifications",

      // Ensure device coverage & stable SDKs for Android
      [
        "expo-build-properties",
        {
          android: {
            abiFilters: ["armeabi-v7a", "arm64-v8a", "x86_64"],
            minSdkVersion: 24,
            targetSdkVersion: 35,
            compileSdkVersion: 35,
          },
        },
      ],
    ],

    web: { favicon: "./assets/favicon.png" },

    extra: {
      // Environment flag
      ENV: process.env.EXPO_PUBLIC_ENV || "development",

      /**
       * ✅ IMPORTANT:
       * Removed OPENAI_API_KEY + GOOGLE_VISION_API_KEY
       * These must be stored server-side only (Firebase Functions / Cloud Run).
       */

      // Firebase (Web SDK key if you use it)
      FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,

      // RevenueCat (these are public SDK keys)
      REVENUECAT_ANDROID_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      REVENUECAT_IOS_API_KEY: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,

      // Weather (not ideal client-side; can be moved server-side later)
      EXPO_PUBLIC_OPENWEATHER_API_KEY:
        process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY,
      OPENWEATHER_API_KEY: process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY,

      // Google OAuth Client IDs (safe to ship; these are not secret keys)
      GOOGLE_EXPO_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID || "",
      GOOGLE_ANDROID_CLIENT_ID:
        process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "",
      GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "",
      GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "",

      // EAS project id (used by getExpoPushTokenAsync)
      eas: { projectId: "344b8eee-6f5e-428b-b32e-ccf851778539" },
    },
  },
};
