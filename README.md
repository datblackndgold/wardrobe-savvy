# Wardrobe Savvy

An Expo and React Native wardrobe app with Firebase-backed clothing catalogs, outfit suggestions, and virtual try-on.

The expanded dashboard adds wear tracking, clothing care, capsules, travel packing, wishlist analysis, batch import, offline browsing and wardrobe exports. See [features and release notes](docs/FEATURES_AND_RELEASE.md) for behavior, test instructions and rollout requirements.

Use Node 22 or newer and the project's existing Firebase/EAS environment configuration.

```sh
npm ci --legacy-peer-deps
npm start
```

The legacy peer flag is currently needed because TensorFlow's React Native adapter declares an older AsyncStorage peer range.

## Checks

```sh
npm test
npm run typecheck
npx expo export --platform android --output-dir dist/android
npx expo export --platform ios --output-dir dist/ios
```

The regression tests exercise the actual TypeScript helpers with service doubles: wardrobe search and sorting, bounded outfit generation, feedback exclusions, concurrent embedding requests, and try-on upload recovery. They make no live AI requests.

Storage rules have a separate integration suite. With Java 21+ installed, run:

```sh
npx --yes --package firebase-tools@14 firebase emulators:exec --only firestore,storage --project demo-wardrobe-savvy "npm run test:emulators"
```

This uses a local demo project and tests owner access, cross-user isolation, image types, file sizes, and deletion. Deploy the reviewed `storage.rules` with the app release so the corrected photo permissions take effect.

## Device verification before release

- Search and filter a populated wardrobe, rotate the device, and try selecting multiple pieces.
- Open an outfit tip for a specific item and change occasion while suggestions load.
- Save a try-on with overlapping layers and compare its saved preview with the editor.
- Interrupt a try-on upload and retry; check Try-On History if the save outcome is uncertain.
- Verify Pro access in an iOS/Android release build. Development-only access uses `__DEV__`.

