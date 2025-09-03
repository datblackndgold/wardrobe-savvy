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
      // Uncomment below for aggressive dev reloads
      // checkAutomatically: 'ON_LOAD',
      // fallbackToCacheTimeout: 0,
    },

    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },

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
      // No extra plugin needed for expo-location; permissions are set below.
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

        // ✅ Location permission (When In Use)
        NSLocationWhenInUseUsageDescription:
          'Wardrobe Savvy uses your location to fetch weather and suggest appropriate outfits.',

        ITSAppUsesNonExemptEncryption: false,
      },
    },

    android: {
      package: 'com.bresolus.wardrobesavvy',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#ffffff',
      },
      edgeToEdgeEnabled: true,
      permissions: [
        'INTERNET',
        'CAMERA',
        'android.permission.READ_MEDIA_IMAGES',

        // ✅ Location permissions
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
      ],
      intentFilters: [
        {
          action: 'VIEW',
          data: [{ scheme: 'wardrobesavvy' }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
      // Billing permission is added by withPurchases.cjs
    },

    web: {
      favicon: './assets/favicon.png',
    },

    extra: {
      ENV: process.env.EXPO_PUBLIC_ENV || 'development',

      // AI / Vision
      OPENAI_API_KEY: process.env.EXPO_PUBLIC_OPENAI_API_KEY,
      GOOGLE_VISION_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY,

      // Firebase
      FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,

      // RevenueCat
      REVENUECAT_ANDROID_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
      REVENUECAT_IOS_API_KEY:
        process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,

      // ✅ Weather — expose with the SAME name code expects
  EXPO_PUBLIC_OPENWEATHER_API_KEY: process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY,

  // (optional legacy) keep your old name too
  OPENWEATHER_API_KEY: process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY,

      // EAS project id
      eas: { projectId: '344b8eee-6f5e-428b-b32e-ccf851778539' },
    },
  },
};
