// src/utils/purchases.ts
import { Platform } from "react-native";
import PurchasesModule, {
  LOG_LEVEL,
  PurchasesPackage,
  PurchasesOffering,
  CustomerInfo,
} from "react-native-purchases";

export type { PurchasesPackage, PurchasesOffering, CustomerInfo };

// Read from EAS env (EXPO_PUBLIC_*) injected at build time
const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
const APP_ENV = process.env.EXPO_PUBLIC_ENV ?? "development";

const core: any = PurchasesModule;

let configured = false;

/** Configure RevenueCat exactly once. Call on app start. */
export function configurePurchases(appUserID?: string | null) {
  if (configured) return;

  const apiKey = Platform.OS === "ios" ? IOS_KEY : ANDROID_KEY;
  if (!apiKey || apiKey.trim().length < 8) {
    console.warn(
      "[Purchases] Missing RevenueCat SDK key. Check EXPO_PUBLIC_REVENUECAT_* env."
    );
    return;
  }

  try {
    // RevenueCat RN SDK v6+ expects an object: { apiKey, appUserID? }
    core.configure({ apiKey, appUserID: appUserID ?? null });

    if (APP_ENV !== "production" && typeof core.setLogLevel === "function") {
      try {
        // Prefer enum, fall back to string if needed
        core.setLogLevel(LOG_LEVEL?.DEBUG ?? "DEBUG");
      } catch {
        // no-op
      }
    }
    configured = true;
  } catch (e) {
    console.warn("[Purchases] configure failed:", e);
  }
}

/** Ensure configured before using any Purchases.* call. Safe to call many times. */
export function ensureConfigured(appUserID?: string | null) {
  if (!configured) configurePurchases(appUserID);
}

/** Optional getter */
export function isConfigured() {
  return configured;
}

async function _getCustomerInfo(): Promise<CustomerInfo> {
  const info = await core.getCustomerInfo();
  return (info?.customerInfo ?? info) as CustomerInfo;
}

export async function getCustomerInfo(): Promise<CustomerInfo> {
  ensureConfigured();
  return _getCustomerInfo();
}

export async function getOfferings(): Promise<{
  current: (PurchasesOffering & { availablePackages?: PurchasesPackage[] }) | null;
  all?: Record<string, PurchasesOffering>;
}> {
  ensureConfigured();
  const res = await core.getOfferings();
  return {
    current: res?.current ?? null,
    all: res?.all ?? undefined,
  };
}

export async function purchasePackage(
  pkg: PurchasesPackage
): Promise<{ customerInfo: CustomerInfo }> {
  ensureConfigured();
  const res = await core.purchasePackage(pkg);
  const customerInfo = (res?.customerInfo ?? res) as CustomerInfo;
  return { customerInfo };
}

export async function restorePurchases(): Promise<{ customerInfo: CustomerInfo }> {
  ensureConfigured();
  const res = await core.restorePurchases();
  const customerInfo = (res?.customerInfo ?? res) as CustomerInfo;
  return { customerInfo };
}

/** Add entitlement change listener with TS-safe wrapper. Returns unsubscribe. */
export function addCustomerInfoUpdateListener(
  cb: (info: CustomerInfo) => void
): () => void {
  ensureConfigured();

  // Newer SDKs expose addCustomerInfoUpdateListener
  if (typeof core.addCustomerInfoUpdateListener === "function") {
    return core.addCustomerInfoUpdateListener(cb);
  }

  // Very old fallback (best-effort): event emitter style
  if (typeof core.addListener === "function") {
    const sub = core.addListener("Purchases-CustomerInfoUpdated", cb);
    return () => {
      try {
        sub?.remove?.();
      } catch {}
    };
  }

  // No-op if unsupported
  return () => {};
}

/** Optional helpers if you later want to link RC identity to your auth user */
// export async function logIn(userId: string) {
//   ensureConfigured();
//   return core.logIn(userId);
// }
// export async function logOut() {
//   ensureConfigured();
//   return core.logOut();
// }

// (Optional convenience default)
export default {
  configurePurchases,
  ensureConfigured,
  isConfigured,
  getCustomerInfo,
  getOfferings,
  purchasePackage,
  restorePurchases,
  addCustomerInfoUpdateListener,
};
