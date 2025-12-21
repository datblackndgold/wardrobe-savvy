// src/screens/SubscriptionScreen.tsx
import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  View,
  Text,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Alert,
  Linking,
  StatusBar,
  StyleSheet,
  Platform,
  AppState,
  AppStateStatus,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext.tsx";
import { auth } from "../firebase.ts";
import { onAuthStateChanged, type User } from "firebase/auth";

// RevenueCat (native)
import Purchases from "react-native-purchases";

// Snackbar (your provider)
import { useSnackbar } from "../components/SnackbarProvider";

// Purchases utils (your wrapper)
import {
  ensureConfigured,
  getCustomerInfo as rcGetCustomerInfo,
  getOfferings as rcGetOfferings,
  purchasePackage as rcPurchasePackage,
  restorePurchases as rcRestorePurchases,
  addCustomerInfoUpdateListener,
  hasActiveEntitlement,
  ENTITLEMENT_ID,
  rcDiagnostics,
} from "../utils/purchases.ts";

import type {
  PurchasesPackage,
  PurchasesOffering,
  CustomerInfo,
} from "../utils/purchases.ts";

const screenWidth = Dimensions.get("window").width;
const isTablet = screenWidth >= 768;

type RouteParams = { onProUpgrade?: () => void };

const TERMS_URL = "https://wardrobe-savvy.com/terms";
const PRIVACY_URL = "https://wardrobe-savvy.com/privacy";

const fmtPrice = (pkg?: PurchasesPackage) =>
  pkg?.product?.priceString || pkg?.product?.price?.toFixed?.(2) || "Unavailable";

// Local alpha helper (duplicate of WardrobeScreen logic, kept local per instructions)
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// --- Helper: treat ANY active entitlement as Pro if specific ID isn't present
function anyActiveEntitlement(info: CustomerInfo | null): boolean {
  try {
    const active = info?.entitlements?.active ?? {};
    return Object.keys(active).length > 0;
  } catch {
    return false;
  }
}

export default function SubscriptionScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { onProUpgrade } = (route.params || {}) as RouteParams;

  // Keep Firebase user in state so the banner reacts to login changes
  const [user, setUser] = useState<User | null>(auth.currentUser ?? null);
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u ?? null));
    return unsub;
  }, []);
  const isGuest = !!user?.isAnonymous;

  const snackbar = useSnackbar();
  const safeSnack = (msg: string) => {
    try {
      (snackbar as any)?.show?.(msg) ||
        (snackbar as any)?.showSnackbar?.(msg) ||
        (snackbar as any)?.notify?.(msg) ||
        Alert.alert("Info", msg);
    } catch {
      Alert.alert("Info", msg);
    }
  };

  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [subStatus, setSubStatus] = useState<"Pro" | "Free" | "Unknown">("Unknown");
  const [selected, setSelected] = useState<"monthly" | "annual" | "lifetime">("monthly");
  const [redeemLaunched, setRedeemLaunched] = useState(false);

  // --- Fetch customer info & offering ---
  const applyStatusFromInfo = useCallback((info: CustomerInfo | null) => {
    // Prefer your configured ENTITLEMENT_ID; fall back to "any active"
    const pro =
      hasActiveEntitlement(info as any, ENTITLEMENT_ID) || anyActiveEntitlement(info as any);
    setSubStatus(pro ? "Pro" : "Free");
  }, []);

  const fetchCustomerInfo = useCallback(async () => {
    try {
      const info = await rcGetCustomerInfo();
      applyStatusFromInfo(info);
    } catch {
      setSubStatus("Unknown");
    }
  }, [applyStatusFromInfo]);

  const fetchOfferings = useCallback(async () => {
    try {
      const ofs = await rcGetOfferings();
      setOffering(ofs?.current ?? null);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to fetch subscription options.");
      setOffering(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    setLoading(true);
    ensureConfigured(); // idempotent
    if ((process.env.EXPO_PUBLIC_ENV || "").toLowerCase() !== "production") {
      rcDiagnostics();
    }
    Promise.all([fetchCustomerInfo(), fetchOfferings()]).finally(() => setLoading(false));
  }, [fetchCustomerInfo, fetchOfferings]);

  // Refresh entitlements whenever this screen regains focus (e.g., after checkout)
  useFocusEffect(
    useCallback(() => {
      fetchCustomerInfo();
    }, [fetchCustomerInfo])
  );

  // Listen for entitlement updates (RC listener)
  useEffect(() => {
    const remove = addCustomerInfoUpdateListener((info: CustomerInfo) => {
      applyStatusFromInfo(info);
      if (anyActiveEntitlement(info) && typeof onProUpgrade === "function") {
        try {
          onProUpgrade();
        } catch { }
      }
    });
    return () => {
      try {
        remove && remove();
      } catch { }
    };
  }, [onProUpgrade, applyStatusFromInfo]);

  // When user returns to the app after Android redeem, nudge & refresh
  useEffect(() => {
    const onAppStateChange = async (state: AppStateStatus) => {
      if (state === "active" && redeemLaunched) {
        setRedeemLaunched(false);
        await fetchCustomerInfo();
        safeSnack(
          "If you redeemed a code, your access will refresh. You can also tap Restore Purchases."
        );
      }
    };
    const sub = AppState.addEventListener("change", onAppStateChange);
    return () => sub.remove();
  }, [redeemLaunched, fetchCustomerInfo]);

  // Identify common packages; still render others
  const { monthly, annual, lifetime, other } = useMemo(() => {
    const pkgs = offering?.availablePackages || [];
    const byId = (id: string) => pkgs.find((p) => p.identifier === id);

    const monthlyGuess =
      byId("rc_monthly") ||
      pkgs.find((p) => /month/i.test(p.identifier)) ||
      pkgs.find((p) => /month/i.test(p.product?.title || ""));

    const annualGuess =
      byId("rc_annual") ||
      pkgs.find((p) => /year|annual/i.test(p.identifier)) ||
      pkgs.find((p) => /year|annual/i.test(p.product?.title || ""));

    const lifetimeGuess =
      byId("rc_lifetime") ||
      pkgs.find((p) => /lifetime/i.test(p.identifier)) ||
      pkgs.find((p) => /lifetime/i.test(p.product?.title || ""));

    const known = new Set([monthlyGuess, annualGuess, lifetimeGuess].filter(Boolean));
    const rest = pkgs.filter((p) => !known.has(p));

    return {
      monthly: monthlyGuess,
      annual: annualGuess,
      lifetime: lifetimeGuess,
      other: rest as PurchasesPackage[],
    };
  }, [offering]);

  useEffect(() => {
    if (!monthly && (annual || lifetime)) {
      setSelected(annual ? "annual" : "lifetime");
    }
  }, [monthly, annual, lifetime]);

  const selectedPkg: PurchasesPackage | undefined = useMemo(
    () => (selected === "monthly" ? monthly : selected === "annual" ? annual : lifetime),
    [selected, monthly, annual, lifetime]
  );

  // ---- Guard: require a full account before purchasing/restoring
  const guardOrUpgrade = useCallback((): boolean => {
    const u = auth.currentUser;
    if (!u) {
      Alert.alert(
        "Sign in required",
        "Create a free account to subscribe and sync across devices.",
        [{ text: "Upgrade", onPress: () => navigation.navigate("ProfileSetup") }]
      );
      return false;
    }
    if (u.isAnonymous) {
      Alert.alert(
        "Upgrade required",
        "You’re in Guest Mode. Upgrade to a full account before subscribing.",
        [{ text: "Upgrade", onPress: () => navigation.navigate("ProfileSetup") }]
      );
      return false;
    }
    return true;
  }, [navigation]);

  const handlePurchaseSelected = async () => {
    if (!selectedPkg) {
      Alert.alert("Not available", "This package is not available right now.");
      return;
    }
    if (!guardOrUpgrade()) return;

    try {
      setPurchasing(true);
      const { customerInfo } = await rcPurchasePackage(selectedPkg);
      if (Platform.OS === "android") {
        // Make sure Play receipt is synced
        await Purchases.syncPurchases();
      }
      applyStatusFromInfo(customerInfo as any);
      if (anyActiveEntitlement(customerInfo as any)) {
        Alert.alert("Success", "Pro unlocked. Enjoy unlimited wardrobe items!", [
          { text: "Continue", onPress: () => navigation.goBack() },
        ]);
        onProUpgrade?.();
      }
    } catch (e: any) {
      if (e?.userCancelled) return;
      Alert.alert("Purchase Error", e?.message || "Unable to complete purchase.");
    } finally {
      setPurchasing(false);
    }
  };

  const handleRestore = async () => {
    if (!guardOrUpgrade()) return;

    try {
      setRestoring(true);
      const { customerInfo } = await rcRestorePurchases();
      if (Platform.OS === "android") {
        await Purchases.syncPurchases();
      }
      applyStatusFromInfo(customerInfo as any);
      if (anyActiveEntitlement(customerInfo as any)) {
        Alert.alert("Restored", "Your Pro access has been restored.", [
          { text: "Continue", onPress: () => navigation.goBack() },
        ]);
        onProUpgrade?.();
      } else {
        Alert.alert("No Purchases", "No active Pro subscription was found to restore.");
      }
    } catch (e: any) {
      Alert.alert("Restore Error", e?.message || "Unable to restore purchases.");
    } finally {
      setRestoring(false);
    }
  };

  // Official code redemption
  const handleRedeemCode = async () => {
    setRedeemLaunched(true);
    try {
      if (Platform.OS === "ios") {
        await Purchases.presentCodeRedemptionSheet(); // iOS 14+
        await fetchCustomerInfo();
        safeSnack(
          "If you redeemed a code, your access will refresh. You can also tap Restore Purchases."
        );
      } else {
        await Linking.openURL("https://play.google.com/redeem");
        // Android handled when app returns to foreground
      }
    } catch (e: any) {
      setRedeemLaunched(false);
      Alert.alert("Redeem Error", e?.message || "Unable to open code redemption.");
    }
  };

  const openLink = async (url: string) => {
    const ok = await Linking.canOpenURL(url);
    if (ok) Linking.openURL(url);
  };

  if (loading) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: theme.colors.background,
          alignItems: "center",
          justifyContent: "center",
        }}
        edges={["top", "left", "right"]}
      >
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  const H_PAD = isTablet ? theme.spacing(4) : theme.spacing(2);

  const legalLine =
    Platform.OS === "ios"
      ? "Payment will be charged to your Apple ID account. Subscriptions auto-renew unless canceled at least 24 hours before the end of the period. Manage your subscription in Settings."
      : "Payments and subscriptions are processed by Google Play. Subscriptions auto-renew unless canceled at least 24 hours before the end of the period. You can manage or cancel in Google Play.";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={["top", "left", "right"]}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: H_PAD,
            paddingTop: theme.spacing(1),
            paddingBottom: theme.spacing(1.5),
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: withAlpha(theme.colors.muted, 0.4),
            backgroundColor: theme.colors.white,
          }}
        >
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              marginRight: theme.spacing(1),
              backgroundColor: withAlpha(theme.colors.textSecondary, 0.08),
            }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            testID="back-button"
          >
            <Ionicons name="arrow-back" size={22} color={theme.colors.textPrimary} />
          </TouchableOpacity>

          <View style={{ flex: 1 }}>
            <Text style={[theme.textStyles.h2, { color: theme.colors.textPrimary, fontWeight: "700" }]}>
              Wardrobe Savvy Premium
            </Text>
            <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary, marginTop: 2 }]}>
              Look your best, every day.
            </Text>
          </View>

          <View style={{ width: 24 }} />
        </View>

        {/* Content */}
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: H_PAD,
            paddingTop: theme.spacing(2),
            paddingBottom: theme.spacing(3),
            rowGap: theme.spacing(2),
          }}
          testID="paywall-scroll"
        >
          {/* Guest banner (reacts to auth changes) */}
          {isGuest ? (
            <View
              style={{
                backgroundColor: withAlpha(theme.colors.warning || "#FFC107", 0.15),
                borderColor: withAlpha(theme.colors.warning || "#FFC107", 0.35),
                borderWidth: StyleSheet.hairlineWidth,
                borderRadius: theme.radius.lg,
                padding: theme.spacing(1.5),
              }}
            >
              <Text style={[theme.textStyles.body, { color: theme.colors.textPrimary }]}>
                You’re in <Text style={{ fontWeight: "700" }}>Guest Mode</Text>. Create a free account to subscribe and
                sync across devices.
              </Text>
              <TouchableOpacity
                onPress={() => navigation.navigate("ProfileSetup")}
                style={{
                  marginTop: theme.spacing(1),
                  paddingVertical: 10,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.primary,
                  alignItems: "center",
                }}
              >
                <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>Upgrade Account</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Benefits */}
          <View
            style={{
              backgroundColor: theme.colors.cardBackground,
              borderRadius: theme.radius.lg,
              padding: theme.spacing(2),
              ...theme.shadow.card,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(theme.colors.muted, 0.2),
            }}
          >
            {[
              "Unlimited favorites & outfits",
              "Calendar planning without limits",
              "Advanced AI outfit suggestions",
              "Priority support & early access",
            ].map((line, idx) => (
              <View
                key={idx}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginBottom: idx === 3 ? 0 : theme.spacing(1),
                }}
              >
                <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
                <Text style={[theme.textStyles.body, { marginLeft: theme.spacing(1), color: theme.colors.textPrimary }]}>
                  {line}
                </Text>
              </View>
            ))}
          </View>

          {/* Plans */}
          <View
            style={{
              backgroundColor: theme.colors.cardBackground,
              borderRadius: theme.radius.lg,
              padding: theme.spacing(2),
              ...theme.shadow.card,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(theme.colors.muted, 0.2),
            }}
          >
            <Text style={[theme.textStyles.body, { color: theme.colors.textSecondary, marginBottom: theme.spacing(1) }]}>
              Choose your plan
            </Text>

            <View style={{ flexDirection: "row", gap: theme.spacing(1) }}>
              <PlanChip
                label={`Monthly · ${fmtPrice(monthly)}`}
                selected={selected === "monthly"}
                onPress={() => setSelected("monthly")}
                disabled={!monthly}
              />
              <PlanChip
                label={`Annual · ${fmtPrice(annual)}`}
                badge="Save"
                selected={selected === "annual"}
                onPress={() => setSelected("annual")}
                disabled={!annual}
              />
              {lifetime ? (
                <PlanChip
                  label={`Lifetime · ${fmtPrice(lifetime)}`}
                  selected={selected === "lifetime"}
                  onPress={() => setSelected("lifetime")}
                />
              ) : null}
            </View>
          </View>

          {/* Primary CTA */}
          <TouchableOpacity
            onPress={handlePurchaseSelected}
            activeOpacity={0.9}
            disabled={purchasing || (!monthly && !annual && !lifetime)}
            style={[
              {
                height: 56,
                borderRadius: theme.radius.lg,
                backgroundColor: theme.colors.primary,
                alignItems: "center",
                justifyContent: "center",
              },
              purchasing && { opacity: 0.7 },
              theme.shadow.md,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Continue"
            testID="continue-button"
          >
            {purchasing ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>Continue</Text>
            )}
          </TouchableOpacity>

          {/* Redeem / Restore / Legal */}
          <View style={{ alignItems: "center", marginTop: theme.spacing(1) }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing(1) }}>
              <TouchableOpacity
                onPress={handleRedeemCode}
                accessibilityRole="button"
                testID="redeem-button"
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>Have a code?</Text>
              </TouchableOpacity>

              <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>•</Text>

              <TouchableOpacity
                onPress={handleRestore}
                accessibilityRole="button"
                disabled={restoring}
                testID="restore-button"
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                {restoring ? (
                  <ActivityIndicator />
                ) : (
                  <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>
                    Restore Purchases
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: "row", gap: theme.spacing(1), marginTop: theme.spacing(1) }}>
              <TouchableOpacity onPress={() => openLink(TERMS_URL)}>
                <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>Terms</Text>
              </TouchableOpacity>
              <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>•</Text>
              <TouchableOpacity onPress={() => openLink(PRIVACY_URL)}>
                <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>Privacy</Text>
              </TouchableOpacity>
            </View>

            <Text
              style={[
                theme.textStyles.small,
                {
                  color: theme.colors.textSecondary,
                  opacity: 0.9,
                  textAlign: "center",
                  marginTop: theme.spacing(1),
                },
              ]}
            >
              {legalLine}
            </Text>
          </View>

          {/* Status Pill */}
          <View
            style={{
              alignSelf: "center",
              marginTop: theme.spacing(2),
              paddingHorizontal: theme.spacing(1.5),
              paddingVertical: theme.spacing(0.75),
              borderRadius: 999,
              backgroundColor:
                subStatus === "Pro"
                  ? withAlpha(theme.colors.success, 0.15)
                  : withAlpha(theme.colors.info, 0.15),
            }}
          >
            <Text
              style={[theme.textStyles.small, { color: theme.colors.textPrimary, fontWeight: "600" }]}
              testID="status-pill"
            >
              Status: {subStatus}
            </Text>
          </View>

          {/* Fallback if no packages */}
          {!monthly && !annual && !lifetime && (offering?.availablePackages?.length ?? 0) === 0 && (
            <Text
              style={[
                theme.textStyles.body,
                { color: theme.colors.textSecondary, textAlign: "center", marginTop: theme.spacing(2) },
              ]}
            >
              No subscription options are available at this time. Please try again later.
            </Text>
          )}

          {/* Any “other” packages */}
          {(offering?.availablePackages?.length ?? 0) > 0 && other.length > 0 && (
            <View style={{ marginTop: theme.spacing(1) }}>
              {other.map((p) => (
                <PlanRow
                  key={p.identifier}
                  title={p.product?.title || p.identifier}
                  price={fmtPrice(p)}
                  caption={p.product?.description || "Subscription"}
                  onPress={async () => {
                    if (!guardOrUpgrade()) return;
                    try {
                      await rcPurchasePackage(p);
                      if (Platform.OS === "android") await Purchases.syncPurchases();
                      await fetchCustomerInfo();
                    } catch { }
                  }}
                />
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function PlanChip({
  label,
  selected,
  onPress,
  badge,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  badge?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.9}
      disabled={disabled}
      style={[
        {
          flex: 1,
          minHeight: 48,
          paddingHorizontal: theme.spacing(1.5),
          borderRadius: theme.radius.md,
          borderWidth: 1.5,
          borderColor: selected ? theme.colors.primary : withAlpha(theme.colors.muted, 0.3),
          backgroundColor: selected ? withAlpha(theme.colors.primary, 0.08) : theme.colors.white,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 6,
          opacity: disabled ? 0.5 : 1,
        },
        theme.shadow.sm,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      {badge ? (
        <View
          style={{
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: theme.radius.sm,
            backgroundColor: theme.colors.accentGold,
            marginRight: 2,
          }}
        >
          <Text style={[theme.textStyles.small, { color: theme.colors.black, fontWeight: "700" }]}>{badge}</Text>
        </View>
      ) : null}
      <Text
        style={[
          theme.textStyles.body,
          {
            color: selected ? theme.colors.textPrimary : theme.colors.textSecondary,
            fontWeight: selected ? "700" : "500",
          },
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function PlanRow({
  title,
  price,
  caption,
  onPress,
}: {
  title: string;
  price: string;
  caption: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={{
        backgroundColor: theme.colors.cardBackground,
        borderRadius: theme.radius.lg,
        padding: theme.spacing(2),
        ...theme.shadow.card,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: withAlpha(theme.colors.muted, 0.2),
        marginTop: theme.spacing(1),
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <View style={{ flex: 1, marginRight: theme.spacing(1) }}>
          <Text style={[theme.textStyles.body, { color: theme.colors.textPrimary, fontWeight: "700" }]}>{title}</Text>
          <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary, marginTop: 2 }]}>{caption}</Text>
        </View>
        <Text style={[theme.textStyles.body, { color: theme.colors.primary, fontWeight: "800" }]}>{price}</Text>
      </View>
    </TouchableOpacity>
  );
}
