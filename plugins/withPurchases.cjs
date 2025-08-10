// Minimal config plugin for react-native-purchases WITHOUT adding iOS entitlements.
// Keeps Android's BILLING permission only.

const { withAndroidManifest } = require('@expo/config-plugins');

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
  // ---- iOS: no local entitlement needed for IAP. Do NOT add any iOS entitlements here. ----

  // ---- Android: ensure BILLING permission ----
  return require('@expo/config-plugins').withAndroidManifest(config, (c) => {
    c.modResults = addBillingPermission(c.modResults);
    return c;
  });
};
