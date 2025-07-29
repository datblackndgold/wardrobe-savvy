import Purchases from 'react-native-purchases';

/**
 * Checks if the current user has Pro (active paid) status.
 * Returns true if the 'pro' entitlement is active, false otherwise.
 */
export async function isProUser(): Promise<boolean> {
  try {
    // @ts-ignore
    const customerInfo = await Purchases.getCustomerInfo();
    return !!customerInfo.entitlements.active['pro'];
  } catch (e) {
    console.warn('Failed to check Pro status:', e);
    return false;
  }
}

/**
 * Call after a successful purchase to ensure status is refreshed.
 * Returns updated 'pro' status.
 */
export async function refreshProStatus(): Promise<boolean> {
  try {
    // @ts-ignore
    const customerInfo = await Purchases.getCustomerInfo();
    return !!customerInfo.entitlements.active['pro'];
  } catch (e) {
    console.warn('Failed to refresh Pro status:', e);
    return false;
  }
}

/**
 * Call to restore previous purchases for this user (if app was reinstalled).
 * Returns true if Pro was restored.
 */
export async function restoreProPurchase(): Promise<boolean> {
  try {
    // @ts-ignore
    const { customerInfo } = await Purchases.restorePurchases();
    return !!customerInfo.entitlements.active['pro'];
  } catch (e) {
    console.warn('Restore failed:', e);
    return false;
  }
}
