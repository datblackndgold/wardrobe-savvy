// Minimal config plugin for RevenueCat / react-native-purchases.
//
// iOS: adds the In‑App Purchases capability by setting the entitlement
//      "com.apple.developer.in-app-purchase" to an empty array.
// Android: ensures the BILLING permission is present in AndroidManifest.xml.
//
// This file is plain JS (no TypeScript), so it works across Expo/EAS without typings.

const { withEntitlementsPlist, withAndroidManifest } = require('@expo/config-plugins');

function addBillingPermission(androidManifest) {
  const root = androidManifest.manifest;
  const KEY = 'uses-permission';
  const NAME = 'com.android.vending.BILLING';

  const current = root[KEY] ?? [];
  const has = current.some((p) => p.$ && p.$['android:name'] === NAME);

  if (!has) {
    const entry = { $: { 'android:name': NAME } };
    root[KEY] = [...current, entry];
  }
  return androidManifest;
}

module.exports = function withPurchases(config) {
  // ---- iOS: add In‑App Purchase entitlement ----
  config = withEntitlementsPlist(config, (c) => {
    // Apple expects this entitlement key; empty array is fine
    c.modResults['com.apple.developer.in-app-purchase'] = [];
    return c;
  });

  // ---- Android: ensure BILLING permission ----
  config = withAndroidManifest(config, (c) => {
    c.modResults = addBillingPermission(c.modResults);
    return c;
  });

  return config;
};
