// app.config.js
import 'dotenv/config';

export default {
  expo: {
    name: 'wardrobe-savvy',
    slug: 'wardrobe-savvy',
    version: '1.1.15',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    newArchEnabled: true,

    // Enable deep links like wardrobesavvy://
    scheme: 'wardrobesavvy',

    // Bundle assets by default (smaller/faster installs)
    assetBundlePatterns: ['**/*'],

    // OTA updates runtime version (works with expo-updates)
    runtimeVersion: { policy: 'appVersion' },

    // EAS Update configuration (used by `eas update`)
    updates: {
      url: 'https://u.expo.dev/344b8eee-6f5e-428b-b32e-ccf851778539',
      // If you want aggressive dev reloads, uncomment:
      // checkAutomatically: 'ON_LOAD',
      // fallbackToCacheTimeout: 0,
    },

    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },

    // Plugins
    // - withPurchases.cjs: your minimal Android Billing plugin (adds billing dependency/permission)
    // - expo-image-picker: ensure iOS permission strings are present
    plugins: [
      './plugins/withPurchases.cjs',
      [
        'expo-image-picker',
        {
          photosPermission:
            'This app needs access to your photo library to upload and manage wardrobe photos.',
          cameraPermission:
            'This app uses the camera to let you add clothes to your wardrobe.',
          savePhotosPermission:
            'Allow Wardrobe Savvy to save photos to your library.',
        },
      ],
      // Example if you later need native build overrides:
      // ['expo-build-properties', { ios: { deploymentTarget: '13.0' } }],
    ],

    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.bresolus.wardrobesavvy',
      infoPlist: {
        NSCameraUsageDescription:
          'This app uses the camera to let you add clothes to your wardrobe.',
        NSPhotoLibraryUsageDescription:
          'This app needs access to your photo library to upload outfit photos.',
        NSPhotoLibraryAddUsageDescription:
          'This app saves captured or edited photos to your library.',
        ITSAppUsesNonExemptEncryption: false,
      },
      // In-App Purchases capability is enabled in App Store Connect;
      // no explicit entitlement key needed here.
    },

    android: {
      package: 'com.bresolus.wardrobesavvy',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#ffffff',
      },
      edgeToEdgeEnabled: true,
      // Keep permissions minimal; declare only what you use.
      // READ_MEDIA_IMAGES is for Android 13+ scoped photo access.
      permissions: [
        'INTERNET',
        'CAMERA',
        'android.permission.READ_MEDIA_IMAGES',
      ],
      // NOTE: The Billing permission is added by your withPurchases.cjs plugin.
    },

    web: {
      favicon: './assets/favicon.png',
    },

    // Everything the app reads at runtime comes from here.
    // Make sure the corresponding EXPO_PUBLIC_* vars are set in `.env` (local)
    // and in EAS (env block or secrets) for cloud builds.
    extra: {
      ENV: process.env.EXPO_PUBLIC_ENV || 'development',

      // AI / Vision
      OPENAI_API_KEY: process.env.EXPO_PUBLIC_OPENAI_API_KEY,
      GOOGLE_VISION_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY,

      // Firebase (only include what your client needs)
      FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,

      // RevenueCat — use *platform* SDK keys (goog_/appl_), NOT the Web key
      REVENUECAT_ANDROID_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      REVENUECAT_IOS_API_KEY: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,

      // EAS project id
      eas: { projectId: '344b8eee-6f5e-428b-b32e-ccf851778539' },
    },
  },
};
