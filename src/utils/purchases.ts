// src/utils/purchases.ts
import { Platform } from 'react-native';
import PurchasesModule, {
  LOG_LEVEL,
  PurchasesPackage,
  PurchasesOffering,
  CustomerInfo,
} from 'react-native-purchases';

// Re‑export types so screens can import from here
export type { PurchasesPackage, PurchasesOffering, CustomerInfo };

/**
 * RevenueCat keys via Expo env (EAS). Set these in your app config:
 *  - EXPO_PUBLIC_REVENUECAT_IOS_API_KEY
 *  - EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY
 *  - (optional) EXPO_PUBLIC_ENV = "production" | "staging" | "development"
 */
const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
const APP_ENV = process.env.EXPO_PUBLIC_ENV ?? 'development';

// Use `any` for maximum cross‑version compatibility
const core: any = PurchasesModule;

let configured = false;

/** Configure RevenueCat exactly once. Safe to call many times. */
export function configurePurchases(appUserID?: string | null) {
  if (configured) return;

  const apiKey = Platform.OS === 'ios' ? IOS_KEY : ANDROID_KEY;
  if (!apiKey || apiKey.trim().length < 8) {
    console.warn(
      '[Purchases] Missing RevenueCat SDK key. Check EXPO_PUBLIC_REVENUECAT_* in your env.'
    );
    return;
  }

  try {
    // RN SDK v6+ expects object: { apiKey, appUserID? }
    if (typeof core.configure === 'function') {
      core.configure({ apiKey, appUserID: appUserID ?? null });
    } else if (typeof core.setup === 'function') {
      // Very old SDKs
      core.setup(apiKey, appUserID ?? null);
    }

    // Verbose logs outside production
    if (APP_ENV !== 'production' && typeof core.setLogLevel === 'function') {
      try {
        core.setLogLevel(LOG_LEVEL?.DEBUG ?? 'DEBUG');
      } catch {
        // no‑op
      }
    }

    configured = true;
  } catch (e) {
    console.warn('[Purchases] configure failed:', e);
  }
}

/** Ensure configured before using any Purchases.* call. Safe to call many times. */
export function ensureConfigured(appUserID?: string | null) {
  if (!configured) configurePurchases(appUserID);
}

/** Optional getter for diagnostics */
export function isConfigured() {
  return configured;
}

/** Internal helper that normalizes customer info across SDK versions */
async function _getCustomerInfo(): Promise<CustomerInfo> {
  // New SDK
  if (typeof core.getCustomerInfo === 'function') {
    const info = await core.getCustomerInfo();
    return (info?.customerInfo ?? info) as CustomerInfo;
  }
  // Old SDK fallback
  if (typeof core.getPurchaserInfo === 'function') {
    const info = await core.getPurchaserInfo();
    return (info?.purchaserInfo ?? info) as CustomerInfo;
  }
  throw new Error('RevenueCat SDK: no getCustomerInfo/getPurchaserInfo available.');
}

export async function getCustomerInfo(): Promise<CustomerInfo> {
  ensureConfigured();
  return _getCustomerInfo();
}

/** Offerings wrapper with stable shape */
export async function getOfferings(): Promise<{
  current: (PurchasesOffering & { availablePackages?: PurchasesPackage[] }) | null;
  all?: Record<string, PurchasesOffering>;
}> {
  ensureConfigured();

  if (typeof core.getOfferings !== 'function') {
    return { current: null, all: undefined };
  }

  const res = await core.getOfferings();
  // New SDK returns { current, all }, older may return similar shape
  return {
    current: res?.current ?? null,
    all: res?.all ?? undefined,
  };
}

/** Purchase a package; always return { customerInfo } */
export async function purchasePackage(
  pkg: PurchasesPackage
): Promise<{ customerInfo: CustomerInfo }> {
  ensureConfigured();

  if (typeof core.purchasePackage !== 'function') {
    throw new Error('RevenueCat SDK: purchasePackage is not available.');
  }

  const res = await core.purchasePackage(pkg);

  // New SDK: { customerInfo } ; old SDK: { purchaserInfo }
  const customerInfo =
    (res?.customerInfo as CustomerInfo) ||
    (res?.purchaserInfo as CustomerInfo) ||
    (res as CustomerInfo);

  return { customerInfo };
}

/** Restore purchases; always return { customerInfo } */
export async function restorePurchases(): Promise<{ customerInfo: CustomerInfo }> {
  ensureConfigured();

  if (typeof core.restorePurchases !== 'function') {
    throw new Error('RevenueCat SDK: restorePurchases is not available.');
  }

  const res = await core.restorePurchases();

  const customerInfo =
    (res?.customerInfo as CustomerInfo) ||
    (res?.purchaserInfo as CustomerInfo) ||
    (res as CustomerInfo);

  return { customerInfo };
}

/**
 * Listen for customer info updates (entitlement changes).
 * Returns an unsubscribe function that safely removes the listener across SDK versions.
 */
export function addCustomerInfoUpdateListener(cb: (info: CustomerInfo) => void): () => void {
  ensureConfigured();

  // Newer SDKs (v6+) expose addCustomerInfoUpdateListener and return a remover function
  if (typeof core.addCustomerInfoUpdateListener === 'function') {
    const remover = core.addCustomerInfoUpdateListener((info: CustomerInfo) => cb(info));
    // If a remover function is returned, use it; otherwise wrap defensively
    if (typeof remover === 'function') {
      return remover;
    }
    // Older variants return an object with .remove()
    if (remover && typeof remover.remove === 'function') {
      return () => {
        try {
          remover.remove();
        } catch {}
      };
    }
    return () => {};
  }

  // Very old fallback (event emitter style)
  if (typeof core.addListener === 'function') {
    const sub = core.addListener('Purchases-CustomerInfoUpdated', cb);
    return () => {
      try {
        sub?.remove?.();
      } catch {}
    };
  }

  // No‑op if unsupported
  return () => {};
}

// Optional convenience default export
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
