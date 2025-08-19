// src/utils/purchases.ts
import { Platform } from "react-native";
import Purchases, {
  LOG_LEVEL,
  CustomerInfo,
  PurchasesOffering,
  PurchasesPackage,
  PurchasesError,
} from "react-native-purchases";
import Constants from "expo-constants";

// Re-export types so screens can import from here
export type { PurchasesPackage, PurchasesOffering, CustomerInfo };

let configured = false;

/** Prefer EXPO_PUBLIC_* runtime envs; fallback to app-config "extra" */
function getRCKeys() {
  const ANDROID_ENV = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
  const IOS_ENV = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;

  const extra: any = Constants?.expoConfig?.extra ?? {};
  const ANDROID_EXTRA = extra?.REVENUECAT_ANDROID_API_KEY;
  const IOS_EXTRA = extra?.REVENUECAT_IOS_API_KEY;

  return {
    androidKey: ANDROID_ENV || ANDROID_EXTRA || "",
    iosKey: IOS_ENV || IOS_EXTRA || "",
  };
}

/** Configure RevenueCat once. Safe to call many times. Never throws. */
export function ensureConfigured(appUserID?: string | null) {
  if (configured || Platform.OS === "web") return;
  const { androidKey, iosKey } = getRCKeys();

  try {
    // Verbose logs while testing
    try {
      Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    } catch {}

    if (Platform.OS === "android") {
      console.log("[RC] ensureConfigured ANDROID key =", androidKey);
      if (!androidKey) throw new Error("Missing Android RevenueCat key");
      if (!androidKey.startsWith("goog_")) {
        console.warn("[RC] Android key does not start with goog_. Check .env/EAS/app.config.");
      }
      Purchases.configure({ apiKey: androidKey, appUserID: appUserID ?? null });
      configured = true;
    } else if (Platform.OS === "ios") {
      console.log("[RC] ensureConfigured iOS key =", iosKey);
      if (!iosKey) throw new Error("Missing iOS RevenueCat key");
      if (!iosKey.startsWith("appl_")) {
        console.warn("[RC] iOS key does not start with appl_. Check .env/EAS/app.config.");
      }
      Purchases.configure({ apiKey: iosKey, appUserID: appUserID ?? null });
      configured = true;
    }
  } catch (e) {
    configured = false;
    console.warn("[RC] configure failed:", e);
  }
}

export function isConfigured() {
  return configured;
}

/** Internal helper to support older/newer RC SDKs */
async function _getCustomerInfo(): Promise<CustomerInfo> {
  const anyPurchases: any = Purchases;
  if (typeof anyPurchases.getCustomerInfo === "function") {
    const res = await anyPurchases.getCustomerInfo();
    return (res?.customerInfo ?? res) as CustomerInfo;
  }
  if (typeof anyPurchases.getPurchaserInfo === "function") {
    const res = await anyPurchases.getPurchaserInfo();
    return (res?.purchaserInfo ?? res) as CustomerInfo;
  }
  throw new Error("RevenueCat SDK: no getCustomerInfo/getPurchaserInfo available.");
}

export async function getCustomerInfo(): Promise<CustomerInfo> {
  ensureConfigured();
  try {
    return await _getCustomerInfo();
  } catch (e: any) {
    console.warn("[RC] getCustomerInfo error:", {
      message: e?.message,
      code: e?.code,
      underlyingErrorMessage: e?.underlyingErrorMessage,
      userInfo: e?.userInfo,
    });
    throw e;
  }
}

export async function getOfferings(): Promise<{
  current: (PurchasesOffering & { availablePackages?: PurchasesPackage[] }) | null;
  all?: Record<string, PurchasesOffering>;
}> {
  ensureConfigured();
  const anyPurchases: any = Purchases;

  if (typeof anyPurchases.getOfferings !== "function") {
    return { current: null, all: undefined };
  }

  try {
    const res = await anyPurchases.getOfferings();
    const current = res?.current ?? null;
    const count = current?.availablePackages?.length ?? 0;
    console.log("[RC] getOfferings → packages:", count);

    if (!current) {
      throw new Error(
        "No offerings available. (Android: verify Internal Testing install, license-tester Gmail, and Play subscriptions are Active.)"
      );
    }
    return { current, all: res?.all ?? undefined };
  } catch (e: any) {
    console.warn("[RC] getOfferings error:", {
      message: e?.message,
      code: e?.code,
      underlyingErrorMessage: e?.underlyingErrorMessage,
      userInfo: e?.userInfo,
    });
    // Surface the most useful string to UI
    const msg =
      e?.underlyingErrorMessage || e?.message || "Failed to fetch offerings from RevenueCat.";
    throw new Error(msg);
  }
}

export async function purchasePackage(
  pkg: PurchasesPackage
): Promise<{ customerInfo: CustomerInfo }> {
  ensureConfigured();
  const anyPurchases: any = Purchases;

  if (typeof anyPurchases.purchasePackage !== "function") {
    throw new Error("RevenueCat SDK: purchasePackage is not available.");
  }

  try {
    const res = await anyPurchases.purchasePackage(pkg);
    const customerInfo =
      (res?.customerInfo as CustomerInfo) ||
      (res?.purchaserInfo as CustomerInfo) ||
      (res as CustomerInfo);
    return { customerInfo };
  } catch (e: PurchasesError | any) {
    console.warn("[RC] purchasePackage error:", {
      message: e?.message,
      code: e?.code,
      underlyingErrorMessage: e?.underlyingErrorMessage,
      userCancelled: e?.userCancelled,
      userInfo: e?.userInfo,
    });
    throw e;
  }
}

export async function restorePurchases(): Promise<{ customerInfo: CustomerInfo }> {
  ensureConfigured();
  const anyPurchases: any = Purchases;

  if (typeof anyPurchases.restorePurchases !== "function") {
    throw new Error("RevenueCat SDK: restorePurchases is not available.");
  }

  try {
    const res = await anyPurchases.restorePurchases();
    const customerInfo =
      (res?.customerInfo as CustomerInfo) ||
      (res?.purchaserInfo as CustomerInfo) ||
      (res as CustomerInfo);
    return { customerInfo };
  } catch (e: any) {
    console.warn("[RC] restorePurchases error:", {
      message: e?.message,
      code: e?.code,
      underlyingErrorMessage: e?.underlyingErrorMessage,
      userInfo: e?.userInfo,
    });
    throw e;
  }
}

/** Listener for entitlement changes */
export function addCustomerInfoUpdateListener(cb: (info: CustomerInfo) => void): () => void {
  ensureConfigured();
  const anyPurchases: any = Purchases;

  if (typeof anyPurchases.addCustomerInfoUpdateListener === "function") {
    const remover = anyPurchases.addCustomerInfoUpdateListener((info: CustomerInfo) => cb(info));
    if (typeof remover === "function") return remover;
    if (remover && typeof remover.remove === "function") return () => remover.remove();
    return () => {};
  }

  if (typeof anyPurchases.addListener === "function") {
    const sub = anyPurchases.addListener("Purchases-CustomerInfoUpdated", cb);
    return () => {
      try {
        sub?.remove?.();
      } catch {}
    };
  }

  return () => {};
}

export default {
  ensureConfigured,
  isConfigured,
  getCustomerInfo,
  getOfferings,
  purchasePackage,
  restorePurchases,
  addCustomerInfoUpdateListener,
};
