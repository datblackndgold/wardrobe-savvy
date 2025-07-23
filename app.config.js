import 'dotenv/config';

export default {
  expo: {
    name: "wardrobe-savvy",
    slug: "wardrobe-savvy",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    runtimeVersion: {
      policy: "appVersion"
    },

    extra: {
      // Use ONLY environment variables here!
      OPENAI_API_KEY: process.env.EXPO_PUBLIC_OPENAI_API_KEY,           // For public API key (if needed in app)
      GOOGLE_VISION_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY,
      ENV: process.env.EXPO_PUBLIC_ENV || "development",
      eas: {
        projectId: "344b8eee-6f5e-428b-b32e-ccf851778539"
      }
    },

    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff"
    },

    ios: {
      supportsTablet: true,
      buildNumber: "1.0.0",
      bundleIdentifier: "com.bresolus.wardrobesavvy",
      infoPlist: {
        NSCameraUsageDescription: "This app uses the camera to let you add clothes to your wardrobe.",
        NSPhotoLibraryUsageDescription: "This app needs access to your photo library to upload outfit photos.",
        ITSAppUsesNonExemptEncryption: false   
      }
    },

    android: {
      package: "com.bresolus.wardrobesavvy",
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff"
      },
      edgeToEdgeEnabled: true,
      permissions: [
        "CAMERA",
        "READ_EXTERNAL_STORAGE",
        "WRITE_EXTERNAL_STORAGE"
      ]
    },

    web: {
      favicon: "./assets/favicon.png"
    }
  }
};
