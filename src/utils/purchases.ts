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

export type { PurchasesPackage, PurchasesOffering, CustomerInfo };

/** Your canonical entitlement id in RevenueCat */
export const ENTITLEMENT_ID =
  process.env.EXPO_PUBLIC_RC_ENTITLEMENT_ID?.trim() || "Pro";

/** Safely check for an active entitlement (case-insensitive) */
export function hasActiveEntitlement(
  info: CustomerInfo | any,
  entitlementId: string = ENTITLEMENT_ID
) {
  const active = info?.entitlements?.active ?? {};
  if (!active || typeof active !== "object") return false;

  if (active[entitlementId]) return true;
  const target = entitlementId.toLowerCase();
  return Object.keys(active).some((k) => k.toLowerCase() === target);
}

type RCKeys = {
  androidKey: string;
  iosKey: string;
  androidSource: "env" | "extra" | "none";
  iosSource: "env" | "extra" | "none";
};

/** Prefer EXPO_PUBLIC_* runtime envs; fallback to app-config "extra" */
function getRCKeys(): RCKeys {
  const ANDROID_ENV = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY?.trim();
  const IOS_ENV = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim();

  const extra: any = Constants?.expoConfig?.extra ?? {};
  const ANDROID_EXTRA = extra?.REVENUECAT_ANDROID_API_KEY?.trim();
  const IOS_EXTRA = extra?.REVENUECAT_IOS_API_KEY?.trim();

  return {
    androidKey: ANDROID_ENV || ANDROID_EXTRA || "",
    iosKey: IOS_ENV || IOS_EXTRA || "",
    androidSource: ANDROID_ENV ? "env" : ANDROID_EXTRA ? "extra" : "none",
    iosSource: IOS_ENV ? "env" : IOS_EXTRA ? "extra" : "none",
  };
}

/** Remember last applied configuration so we don't reconfigure unnecessarily */
let _configured = false;
let _lastKey = "";
let _lastAppUserID: string | null | undefined;

export function isConfigured() {
  return _configured;
}

/** Configure RevenueCat once (per platform + key + appUserID). Safe to call many times. */
export function ensureConfigured(appUserID?: string | null) {
  if (Platform.OS === "web") return;

  const { androidKey, iosKey } = getRCKeys();
  const isProd = (process.env.EXPO_PUBLIC_ENV || "").toLowerCase() === "production";

  try {
    // Verbose logs outside production
    try {
      Purchases.setLogLevel(isProd ? LOG_LEVEL.INFO : LOG_LEVEL.DEBUG);
    } catch {}

    const key = Platform.OS === "android" ? androidKey : iosKey;
    if (!key) {
      console.warn("[RC] Missing RevenueCat key for", Platform.OS);
      _configured = false;
      return;
    }

    // If already configured with the same key + appUserID, skip
    if (_configured && _lastKey === key && _lastAppUserID === (appUserID ?? null)) {
      return;
    }

    if (Platform.OS === "android") {
      if (!key.startsWith("goog_")) {
        console.warn("[RC] Android key does not start with goog_. Check .env/EAS/app.config.");
      }
      Purchases.configure({ apiKey: key, appUserID: appUserID ?? null });
    } else if (Platform.OS === "ios") {
      if (!key.startsWith("appl_")) {
        console.warn("[RC] iOS key does not start with appl_. Check .env/EAS/app.config.");
      }
      Purchases.configure({ apiKey: key, appUserID: appUserID ?? null });
    }

    _configured = true;
    _lastKey = key;
    _lastAppUserID = appUserID ?? null;
  } catch (e) {
    _configured = false;
    console.warn("[RC] configure failed:", e);
  }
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
        "No offerings available. (Android internal testing: install from Play *Internal testing* track with a whitelisted tester account that has a valid payment profile and your subscriptions must be Active.)"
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

/** Quick one-call diagnostic you can log from the paywall to spot configuration issues */
export function rcDiagnostics() {
  const keys = getRCKeys();
  const pkg =
    (Constants.expoConfig as any)?.android?.package ||
    (Constants.expoConfig as any)?.ios?.bundleIdentifier ||
    "unknown";
  console.log("[RC][diag]", {
    platform: Platform.OS,
    env: process.env.EXPO_PUBLIC_ENV,
    androidKeySource: keys.androidSource,
    iosKeySource: keys.iosSource,
    configured: _configured,
    packageId: pkg,
  });
}

export default {
  ENTITLEMENT_ID,
  hasActiveEntitlement,
  ensureConfigured,
  isConfigured,
  getCustomerInfo,
  getOfferings,
  purchasePackage,
  restorePurchases,
  addCustomerInfoUpdateListener,
  rcDiagnostics,
};
