// app.config.js
import "dotenv/config";

/**
 * Wardrobe Savvy — Expo App Config (JS)
 * - Uses custom scheme `wardrobesavvy` for native deep links
 * - Reads client IDs / API keys from EXPO_PUBLIC_* env vars
 * - NOTE: With app.config.js you must bump `version` and platform build numbers manually.
 */

export default {
  expo: {
    name: "wardrobe-savvy",
    slug: "wardrobe-savvy",
    owner: "bresolus",

    // 🔢 Marketing version (CFBundleShortVersionString on iOS)
    // Bump this when submitting a new build to App Store Connect.
    version: "1.1.18",

    // 🔢 Platform build numbers (read by EAS when appVersionSource=local)
    ios: {
      // Increment for each submission to App Store Connect
      buildNumber: "1.0.24",
      supportsTablet: true,
      bundleIdentifier: "com.bresolus.wardrobesavvy",
      usesAppleSignIn: true,

      // EAS injects path via env; local fallback included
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
      // Increment this when shipping a new Android update
      versionCode: 25,
      package: "com.bresolus.wardrobesavvy",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff",
      },
      edgeToEdgeEnabled: true,

      // EAS injects path via env; local fallback included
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

      // Deep-link intent for OAuth return + app routes (native builds)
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

    // OTA updates runtime version (expo-updates)
    runtimeVersion: { policy: "appVersion" },

    // EAS Update channel
    updates: {
      url: "https://u.expo.dev/344b8eee-6f5e-428b-b32e-ccf851778539",
    },

    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff",
    },

    plugins: [
      // RevenueCat (custom plugin)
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

      // Notifications plugin (required for native push)
      "expo-notifications",
    ],

    // (Optional) Android notification styling
    // notification: {
    //   icon: "./assets/notification-icon.png",
    //   color: "#111827"
    // },

    web: {
      favicon: "./assets/favicon.png",
    },

    extra: {
      // Environment flag
      ENV: process.env.EXPO_PUBLIC_ENV || "development",

      // AI / Vision
      OPENAI_API_KEY: process.env.EXPO_PUBLIC_OPENAI_API_KEY,
      GOOGLE_VISION_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY,

      // Firebase (Web SDK key if you use it)
      FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,

      // RevenueCat
      REVENUECAT_ANDROID_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      REVENUECAT_IOS_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,

      // Weather
      EXPO_PUBLIC_OPENWEATHER_API_KEY:
        process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY,
      OPENWEATHER_API_KEY: process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY,

      // Google OAuth Client IDs
      GOOGLE_EXPO_CLIENT_ID:
        process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID || "",
      GOOGLE_ANDROID_CLIENT_ID:
        process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "",
      GOOGLE_IOS_CLIENT_ID:
        process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "",
      GOOGLE_WEB_CLIENT_ID:
        process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "",

      // EAS project id (used by getExpoPushTokenAsync)
      eas: { projectId: "344b8eee-6f5e-428b-b32e-ccf851778539" },
    },
  },
};
