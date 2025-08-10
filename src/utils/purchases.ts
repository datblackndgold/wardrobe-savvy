// src/utils/purchases.ts
import { Platform } from 'react-native';
import PurchasesModule, {
  PurchasesPackage,
  PurchasesOffering,
  CustomerInfo,
} from 'react-native-purchases';

export type { PurchasesPackage, PurchasesOffering, CustomerInfo };

// Env keys (set in EAS -> Build profile or .env via EXPO_PUBLIC_*)
const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
const APP_ENV = process.env.EXPO_PUBLIC_ENV ?? 'development';

// Go through `any` to smooth over SDK typings/version differences.
const core: any = PurchasesModule;

type Listener = (info: CustomerInfo) => void;

// Helper: always return { customerInfo } to avoid union types in callers
function toCustomerInfoObject(res: any): { customerInfo: CustomerInfo } {
  if (res?.customerInfo) return { customerInfo: res.customerInfo as CustomerInfo };
  return { customerInfo: res as CustomerInfo };
}

const Purchases = {
  /**
   * Call once on app start.
   * Picks the correct platform key and enables debug logs in development.
   */
  configure(): void {
    const apiKey = Platform.OS === 'ios' ? IOS_KEY : ANDROID_KEY;
    if (!apiKey) {
      // Don’t throw in production; just warn to avoid crashing the app.
      // eslint-disable-next-line no-console
      console.warn(
        '[Purchases] Missing RevenueCat SDK key for platform:',
        Platform.OS,
        '(set EXPO_PUBLIC_REVENUECAT_IOS_API_KEY / EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY)'
      );
      return;
    }

    try {
      // Newer SDKs: configure({ apiKey })
      // Older SDKs sometimes exposed configure(apiKey: string)
      if (typeof core.configure === 'function') {
        core.configure.length === 1
          ? core.configure(apiKey)
          : core.configure({ apiKey });
      }
      // Optional debug logs
      if (APP_ENV !== 'production' && typeof core.setLogLevel === 'function') {
        // core.setLogLevel('DEBUG') in newer SDKs; accept string or enum
        try { core.setLogLevel('DEBUG'); } catch {}
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn('[Purchases] configure failed:', e);
    }
  },

  async getCustomerInfo(): Promise<CustomerInfo> {
    const info = await core.getCustomerInfo();
    return (info?.customerInfo ?? info) as CustomerInfo;
  },

  /**
   * Normalized shape to guard against SDK drift.
   * Ensures `current` exists (possibly null) and exposes `availablePackages` on it when present.
   */
  async getOfferings(): Promise<{
    current: (PurchasesOffering & { availablePackages?: PurchasesPackage[] }) | null;
    all?: Record<string, PurchasesOffering>;
  }> {
    const res = await core.getOfferings();
    // Some SDKs return { current, all }, others may differ slightly.
    const current = res?.current ?? null;
    return {
      current,
      all: res?.all ?? undefined,
    };
  },

  /**
   * Adds a listener; returns an unsubscribe function (no-op on very old SDKs).
   */
  addCustomerInfoUpdateListener(cb: Listener): () => void {
    if (typeof core.addCustomerInfoUpdateListener === 'function') {
      const maybeToken = core.addCustomerInfoUpdateListener(cb);
      // If SDK supports removal by token:
      if (maybeToken && typeof core.removeCustomerInfoUpdateListener === 'function') {
        return () => {
          try { core.removeCustomerInfoUpdateListener(maybeToken); } catch {}
        };
      }
      // Older SDKs had no explicit remove; return a no-op cleanup.
      return () => {};
    }
    return () => {};
  },

  /**
   * Always returns { customerInfo } for simpler call sites.
   */
  async purchasePackage(pkg: PurchasesPackage): Promise<{ customerInfo: CustomerInfo }> {
    const res = await core.purchasePackage(pkg);
    return toCustomerInfoObject(res);
  },

  /**
   * Always returns { customerInfo } for simpler call sites.
   */
  async restorePurchases(): Promise<{ customerInfo: CustomerInfo }> {
    const res = await core.restorePurchases();
    return toCustomerInfoObject(res);
  },
};

export default Purchases;
