// src/utils/subscriptions.ts
import Purchases, { CustomerInfo } from "react-native-purchases";

/** Keep this in one place so you can change it easily later. */
export const ENTITLEMENT_ID =
  // allow override from env if you ever rename it
  process.env.EXPO_PUBLIC_RC_ENTITLEMENT_ID?.trim() || "Pro";

/** Case‑insensitive entitlement check that works even if the key’s casing differs. */
function hasActiveEntitlement(info: CustomerInfo | any, entitlementId = ENTITLEMENT_ID): boolean {
  const active = info?.entitlements?.active ?? {};
  if (!active || typeof active !== "object") return false;

  // Exact match first (fast path)
  if (active[entitlementId]) return true;

  // Fallback: case-insensitive search (handles "Pro" vs "pro")
  const target = entitlementId.toLowerCase();
  return Object.keys(active).some((k) => k.toLowerCase() === target);
}

/**
 * Checks if the current user has Pro (active paid) status.
 * Returns true if the entitlement is active, false otherwise.
 */
export async function isProUser(): Promise<boolean> {
  try {
    const info: CustomerInfo = await Purchases.getCustomerInfo();
    const ok = hasActiveEntitlement(info);
    // Optional debug line — remove if noisy
    console.log("[RC] isProUser =", ok, " (entitlements:", Object.keys(info?.entitlements?.active ?? {}), ")");
    return ok;
  } catch (e) {
    console.warn("Failed to check Pro status:", e);
    return false;
  }
}

/**
 * Call after a successful purchase to ensure status is refreshed.
 * Returns updated Pro status.
 */
export async function refreshProStatus(): Promise<boolean> {
  try {
    const info: CustomerInfo = await Purchases.getCustomerInfo(); // RC SDK already refreshes after purchase
    return hasActiveEntitlement(info);
  } catch (e) {
    console.warn("Failed to refresh Pro status:", e);
    return false;
  }
}

/**
 * Call to restore previous purchases for this user (e.g., after reinstall).
 * Returns true if Pro was restored.
 */
export async function restoreProPurchase(): Promise<boolean> {
  try {
    const result = await Purchases.restorePurchases();
    // new SDKs return { customerInfo }, older types sometimes return the info directly
    const info: CustomerInfo = (result as any)?.customerInfo ?? (result as any);
    const ok = hasActiveEntitlement(info);
    console.log("[RC] restoreProPurchase ->", ok);
    return ok;
  } catch (e) {
    console.warn("Restore failed:", e);
    return false;
  }
}
