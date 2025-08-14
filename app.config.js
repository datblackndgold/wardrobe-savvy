// app.config.js
import 'dotenv/config';

export default {
  expo: {
    name: "wardrobe-savvy",
    slug: "wardrobe-savvy",
    version: "1.1.13",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,

    // Enable deep links like wardrobesavvy://...
    scheme: "wardrobesavvy",

    // Bundle all assets by default (smaller/faster installs)
    assetBundlePatterns: ["**/*"],

    // OTA updates runtime version (requires expo-updates)
    runtimeVersion: { policy: "appVersion" },

    // EAS Update configuration (required for `eas update`)
    updates: {
      url: "https://u.expo.dev/344b8eee-6f5e-428b-b32e-ccf851778539",
      // Optional during development:
      // checkAutomatically: "ON_LOAD",
      // fallbackToCacheTimeout: 0
    },

    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff"
    },

    // Plugins
    // - withPurchases.cjs: your minimal Android Billing plugin
    // - expo-image-picker: ensure permission strings are present on iOS
    plugins: [
      "./plugins/withPurchases.cjs",
      [
        "expo-image-picker",
        {
          photosPermission:
            "This app needs access to your photo library to upload and manage wardrobe photos.",
          cameraPermission:
            "This app uses the camera to let you add clothes to your wardrobe.",
          // iOS 11+: when writing/saving to the photo library
          savePhotosPermission:
            "Allow Wardrobe Savvy to save photos to your library."
        }
      ]
      // If you ever need to tweak native build properties:
      // ["expo-build-properties", { ios: { deploymentTarget: "13.0" } }]
    ],

    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.bresolus.wardrobesavvy",
      infoPlist: {
        NSCameraUsageDescription:
          "This app uses the camera to let you add clothes to your wardrobe.",
        NSPhotoLibraryUsageDescription:
          "This app needs access to your photo library to upload outfit photos.",
        NSPhotoLibraryAddUsageDescription:
          "This app saves captured or edited photos to your library.",
        ITSAppUsesNonExemptEncryption: false
      }
      // In‑App Purchases don’t require an explicit entitlement key here;
      // you enable the capability in App Store Connect.
    },

    android: {
      package: "com.bresolus.wardrobesavvy",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff"
      },
      edgeToEdgeEnabled: true,
      // Keep permissions minimal; declare only what you use.
      // READ_MEDIA_IMAGES is for Android 13+ scoped storage.
      permissions: [
        "INTERNET",
        "CAMERA",
        "android.permission.READ_MEDIA_IMAGES"
        // Older devices may still prompt for READ/WRITE_EXTERNAL_STORAGE automatically
        // if needed by libraries; avoid adding them unless required.
      ]
    },

    web: {
      favicon: "./assets/favicon.png"
    },

    extra: {
      OPENAI_API_KEY: process.env.EXPO_PUBLIC_OPENAI_API_KEY,
      GOOGLE_VISION_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY,
      ENV: process.env.EXPO_PUBLIC_ENV || "development",
      eas: { projectId: "344b8eee-6f5e-428b-b32e-ccf851778539" }
    }
  }
};
