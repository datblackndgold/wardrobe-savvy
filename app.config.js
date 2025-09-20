import "dotenv/config";

/**
 * Wardrobe Savvy — Expo App Config
 *
 * Notes:
 * - Using expo-auth-session for Google Sign-In (no native GoogleSignIn plugin needed).
 * - Custom scheme `wardrobesavvy` is set for OAuth/deep links.
 * - iOS/Android Google client IDs are provided via EXPO_PUBLIC_* env vars (see extra.* below).
 * - Firebase native config files are referenced via env-aware paths for EAS Build.
 */

export default {
  expo: {
    name: "wardrobe-savvy",
    slug: "wardrobe-savvy",
    version: "1.1.16",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,

    // Enable deep links like wardrobesavvy://
    scheme: "wardrobesavvy",

    // Bundle assets by default (smaller/faster installs)
    assetBundlePatterns: ["**/*"],

    // OTA updates runtime version (works with expo-updates)
    runtimeVersion: { policy: "appVersion" },

    // EAS Update configuration (used by `eas update`)
    updates: {
      url: "https://u.expo.dev/344b8eee-6f5e-428b-b32e-ccf851778539",
      // checkAutomatically: "ON_LOAD",
      // fallbackToCacheTimeout: 0,
    },

    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff",
    },

    plugins: [
      // RevenueCat (your custom plugin)
      "./plugins/withPurchases.cjs",

      // Image Picker (with permission strings)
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

      // ------------------------------------------------------------
      // ✅ Analytics OPTIONS (choose ONE path; leave commented if unused)
      //
      // Option A) Native Firebase Analytics via React Native Firebase
      //    1) Install:  npx expo install @react-native-firebase/app @react-native-firebase/analytics
      //    2) Ensure service files exist:
      //         - ios/GoogleService-Info.plist
      //         - android/app/google-services.json
      //    3) Uncomment the plugin block below.
      //    4) Build a dev client (won’t run in stock Expo Go):
      //         npx expo prebuild --clean
      //         npx expo run:ios   OR   npx expo run:android
      //
      // ["@react-native-firebase/app"],
      // ["@react-native-firebase/analytics"],
      // ["expo-build-properties", { ios: { useFrameworks: "static", deploymentTarget: "13.0" } }],
      //
      // Option B) Firebase JS SDK Analytics (works in Expo Go)
      //    - Install: npm i firebase
      //    - In code, guard with `isSupported()` and initialize using your web `measurementId`.
      //
      // ------------------------------------------------------------
    ],

    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.bresolus.wardrobesavvy",
      usesAppleSignIn: true, // required for expo-apple-authentication

      // ✅ Env-aware path for Firebase plist (EAS injects via GOOGLE_SERVICES_PLIST)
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
        // Not required for expo-auth-session, but if you ever want to open Google apps directly:
        // LSApplicationQueriesSchemes: ["google", "comgooglechrome"],
      },
    },

    android: {
      package: "com.bresolus.wardrobesavvy",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff",
      },
      edgeToEdgeEnabled: true,

      // ✅ Env-aware path for Firebase json (EAS injects via GOOGLE_SERVICES_JSON)
      googleServicesFile:
        process.env.GOOGLE_SERVICES_JSON || "./google-services.json",

      permissions: [
        "INTERNET",
        "CAMERA",
        // Android 13+ photo access
        "android.permission.READ_MEDIA_IMAGES",
        // Location permissions
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
      ],

      // Deep link intent for your custom scheme (helps OAuth return to app)
      intentFilters: [
        {
          action: "VIEW",
          data: [{ scheme: "wardrobesavvy" }],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
      // Billing permission is added by withPurchases.cjs
    },

    web: {
      favicon: "./assets/favicon.png",
    },

    extra: {
      // Environment
      ENV: process.env.EXPO_PUBLIC_ENV || "development",

      // AI / Vision
      OPENAI_API_KEY: process.env.EXPO_PUBLIC_OPENAI_API_KEY,
      GOOGLE_VISION_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY,

      // Firebase (JS SDK web key if referenced at runtime)
      FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,

      // RevenueCat
      REVENUECAT_ANDROID_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      REVENUECAT_IOS_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,

      // Weather
      EXPO_PUBLIC_OPENWEATHER_API_KEY:
        process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY,
      OPENWEATHER_API_KEY: process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY, // (legacy fallback)

      // Google OAuth Client IDs (for expo-auth-session)
      GOOGLE_EXPO_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID, // Expo Go (proxy) testing
      GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID, // iOS standalone/dev build
      GOOGLE_ANDROID_CLIENT_ID:
        process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID, // Android standalone/dev build
      GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, // Web

      // EAS project id
      eas: { projectId: "344b8eee-6f5e-428b-b32e-ccf851778539" },
    },
  },
};
