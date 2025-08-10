// src/screens/SubscriptionScreen.tsx
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Alert,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import Purchases, {
  PurchasesPackage,
  PurchasesOffering,
  CustomerInfo,
} from '../utils/purchases.ts';
import { Ionicons } from '@expo/vector-icons';

// iPad/tablet detection
const screenWidth = Dimensions.get('window').width;
const isTablet = screenWidth >= 768;

type RouteParams = {
  onProUpgrade?: () => void;
};

// Safe price formatter
const fmtPrice = (pkg?: PurchasesPackage) =>
  pkg?.product?.priceString || pkg?.product?.price?.toFixed?.(2) || '';

// ---- Helper: unwrap CustomerInfo from possible shapes ----
type CustomerInfoLike = CustomerInfo | { customerInfo: CustomerInfo };
function unwrapCustomerInfo(res: CustomerInfoLike): CustomerInfo {
  return (res as any)?.customerInfo ? (res as any).customerInfo as CustomerInfo : (res as CustomerInfo);
}

export default function SubscriptionScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { onProUpgrade } = (route.params || {}) as RouteParams;

  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [subStatus, setSubStatus] = useState<'Pro' | 'Free' | 'Unknown'>('Unknown');

  // --- Fetch customer info + active offering ---
  const fetchCustomerInfo = useCallback(async () => {
    try {
      const info = await Purchases.getCustomerInfo();
      const isPro = !!info.entitlements?.active?.['Pro']; // Capital P per your project
      setSubStatus(isPro ? 'Pro' : 'Free');
    } catch {
      setSubStatus('Unknown');
    }
  }, []);

  const fetchOfferings = useCallback(async () => {
    try {
      const offerings = await Purchases.getOfferings();
      setOffering(offerings.current ?? null);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to fetch subscription options.');
      setOffering(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchCustomerInfo(), fetchOfferings()]).finally(() => setLoading(false));
  }, [fetchCustomerInfo, fetchOfferings]);

  // Listen for entitlement updates (e.g., purchase completes elsewhere)
  useEffect(() => {
    const remove = Purchases.addCustomerInfoUpdateListener((info: CustomerInfo) => {
      const isPro = !!info.entitlements?.active?.['Pro'];
      setSubStatus(isPro ? 'Pro' : 'Free');
      if (isPro && typeof onProUpgrade === 'function') {
        try {
          onProUpgrade();
        } catch {}
      }
    });
    return () => {
      // wrapper returns a no-op cleanup in older SDKs
      remove && remove();
    };
  }, [onProUpgrade]);

  // Identify common packages; still render any others too
  const { monthly, annual, lifetime, other } = useMemo(() => {
    const pkgs = offering?.availablePackages || [];
    const byId = (id: string) => pkgs.find(p => p.identifier === id);

    // Common RevenueCat identifiers (adjust if your dashboard uses different IDs)
    const monthlyGuess =
      byId('rc_monthly') ||
      pkgs.find(p => /month/i.test(p.identifier)) ||
      pkgs.find(p => /month/i.test(p.product?.title || ''));

    const annualGuess =
      byId('rc_annual') ||
      pkgs.find(p => /year|annual/i.test(p.identifier)) ||
      pkgs.find(p => /year|annual/i.test(p.product?.title || ''));

    const lifetimeGuess =
      byId('rc_lifetime') ||
      pkgs.find(p => /lifetime/i.test(p.identifier)) ||
      undefined;

    const known = new Set([monthlyGuess, annualGuess, lifetimeGuess].filter(Boolean));
    const rest = pkgs.filter(p => !known.has(p));

    return { monthly: monthlyGuess, annual: annualGuess, lifetime: lifetimeGuess, other: rest };
  }, [offering]);

  const handlePurchase = async (pkg: PurchasesPackage) => {
    try {
      setPurchasing(true);
      const res = await Purchases.purchasePackage(pkg);
      const customerInfo = unwrapCustomerInfo(res as any);
      const isPro = !!customerInfo.entitlements?.active?.['Pro'];
      setSubStatus(isPro ? 'Pro' : 'Free');
      if (isPro) {
        Alert.alert('Success', 'You’re now Pro! 🎉', [
          { text: 'Continue', onPress: () => navigation.goBack() },
        ]);
        if (typeof onProUpgrade === 'function') {
          try {
            onProUpgrade();
          } catch {}
        }
      }
    } catch (e: any) {
      if (e?.userCancelled) return; // user cancelled, no need to alert
      Alert.alert('Purchase Error', e?.message || 'Unable to complete purchase.');
    } finally {
      setPurchasing(false);
    }
  };

  const handleRestore = async () => {
    try {
      setRestoring(true);
      const res = await Purchases.restorePurchases();
      const customerInfo = unwrapCustomerInfo(res as any);
      const isPro = !!customerInfo.entitlements?.active?.['Pro'];
      setSubStatus(isPro ? 'Pro' : 'Free');
      if (isPro) {
        Alert.alert('Restored', 'Your Pro access has been restored.', [
          { text: 'Continue', onPress: () => navigation.goBack() },
        ]);
        if (typeof onProUpgrade === 'function') {
          try {
            onProUpgrade();
          } catch {}
        }
      } else {
        Alert.alert('No Purchases', 'We could not find an active Pro subscription to restore.');
      }
    } catch (e: any) {
      Alert.alert('Restore Error', e?.message || 'Unable to restore purchases.');
    } finally {
      setRestoring(false);
    }
  };

  // Floating Back Button
  const BackButton = () => (
    <TouchableOpacity
      style={[styles.backButton, isTablet && styles.backButtonTablet]}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      <Ionicons name="arrow-back" size={isTablet ? 38 : 28} color="#222" />
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <BackButton />
        <ActivityIndicator size="large" color="#3887fd" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={[styles.container, isTablet && styles.containerTablet]}>
      <BackButton />

      <View style={[styles.headerSection, { marginTop: isTablet ? 60 : 36 }, isTablet && styles.headerSectionTablet]}>
        <Ionicons name="star" size={isTablet ? 72 : 52} color="#3887fd" style={{ marginBottom: 8 }} />
        <Text style={[styles.title, isTablet && styles.titleTablet]}>Unlock Wardrobe Savvy Pro</Text>
        <Text style={[styles.subtitle, isTablet && styles.subtitleTablet]}>7‑Day Free Trial • Cancel Anytime</Text>
      </View>

      <View style={[styles.featuresList, isTablet && styles.featuresListTablet]}>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Unlimited favorites & outfits</Text>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Unlimited calendar planning</Text>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Advanced AI outfit suggestions</Text>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Priority support & early access</Text>
      </View>

      {/* Primary packages if available */}
      {monthly && (
        <PlanCard
          label="Monthly"
          price={fmtPrice(monthly)}
          caption="Full access, billed monthly"
          disabled={purchasing}
          onPress={() => handlePurchase(monthly)}
        />
      )}
      {annual && (
        <PlanCard
          label="Annual"
          price={fmtPrice(annual)}
          caption="Best value — 12 months access"
          disabled={purchasing}
          highlight
          onPress={() => handlePurchase(annual)}
        />
      )}
      {lifetime && (
        <PlanCard
          label="Lifetime"
          price={fmtPrice(lifetime)}
          caption="One‑time purchase"
          disabled={purchasing}
          onPress={() => handlePurchase(lifetime)}
        />
      )}

      {/* Any other packages listed by your offering */}
      {(!monthly && !annual && !lifetime && offering?.availablePackages?.length === 0) && (
        <Text style={[styles.noPackages, isTablet && styles.noPackagesTablet]}>
          No subscription options available right now. Please check back soon.
        </Text>
      )}
      {offering?.availablePackages && (
        <View style={{ marginTop: 10 }}>
          {other.map(p => (
            <PlanCard
              key={p.identifier}
              label={p.product?.title || p.identifier}
              price={fmtPrice(p)}
              caption={p.product?.description || 'Subscription'}
              disabled={purchasing}
              onPress={() => handlePurchase(p)}
            />
          ))}
        </View>
      )}

      <TouchableOpacity
        style={[styles.restoreBtn, isTablet && styles.restoreBtnTablet]}
        onPress={handleRestore}
        disabled={restoring}
      >
        {restoring ? (
          <ActivityIndicator />
        ) : (
          <Text style={[styles.restoreBtnText, isTablet && styles.restoreBtnTextTablet]}>Restore Purchase</Text>
        )}
      </TouchableOpacity>

      <View style={[styles.statusPill, subStatus === 'Pro' ? styles.statusPro : styles.statusFree]}>
        <Text style={styles.statusText}>Status: {subStatus}</Text>
      </View>

      <Text style={[styles.disclaimer, isTablet && styles.disclaimerTablet]}>
        After your 7‑day trial, your subscription will automatically continue unless canceled at
        least 24 hours before the end of the period. Manage or cancel in your account settings.
        By subscribing, you agree to our Terms of Use and Privacy Policy.
      </Text>
    </ScrollView>
  );
}

function PlanCard({
  label,
  price,
  caption,
  onPress,
  disabled,
  highlight,
}: {
  label: string;
  price: string;
  caption: string;
  onPress: () => void;
  disabled?: boolean;
  highlight?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[styles.card, highlight && styles.cardHighlight, isTablet && styles.cardTablet]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {highlight && <Ionicons name="star" size={20} color="#ffb020" style={{ marginRight: 6 }} />}
        <Text style={styles.cardTitle}>{label}</Text>
      </View>
      <Text style={styles.cardPrice}>{price}</Text>
      <Text style={styles.cardCaption}>{caption}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 18,
    backgroundColor: '#f9f9f9',
    paddingBottom: 60,
  },
  containerTablet: {
    paddingHorizontal: 90,
    paddingBottom: 120,
  },
  backButton: {
    position: 'absolute',
    top: 12,
    left: 5,
    zIndex: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
  backButtonTablet: {
    top: 30,
    left: 28,
    padding: 12,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f9f9f9',
  },
  headerSection: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 16,
  },
  headerSectionTablet: {
    marginTop: 40,
    marginBottom: 32,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#222',
  },
  titleTablet: {
    fontSize: 38,
  },
  subtitle: {
    fontSize: 15,
    color: '#3887fd',
    fontWeight: '600',
  },
  subtitleTablet: {
    fontSize: 22,
    marginTop: 4,
  },
  featuresList: {
    backgroundColor: '#f0f4fc',
    borderRadius: 10,
    padding: 15,
    marginVertical: 12,
    borderWidth: 1,
    borderColor: '#e2eafc',
  },
  featuresListTablet: {
    padding: 28,
    borderRadius: 18,
    marginVertical: 24,
  },
  featureItem: {
    fontSize: 15,
    color: '#444',
    marginVertical: 3,
  },
  featureItemTablet: {
    fontSize: 20,
    marginVertical: 7,
  },
  card: {
    borderRadius: 14,
    backgroundColor: '#fff',
    padding: 18,
    marginBottom: 18,
    borderColor: '#e2eafc',
    borderWidth: 1.5,
    elevation: 2,
  },
  cardHighlight: {
    borderWidth: 2,
    borderColor: '#3887fd',
  },
  cardTablet: {
    borderRadius: 22,
    padding: 32,
    marginBottom: 32,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#222' },
  cardPrice: { fontSize: 20, fontWeight: '800', color: '#3887fd', marginTop: 4 },
  cardCaption: { color: '#666', marginTop: 2 },

  restoreBtn: {
    marginTop: 12,
    alignSelf: 'center',
    backgroundColor: '#f0f4fc',
    borderRadius: 7,
    paddingHorizontal: 30,
    paddingVertical: 10,
  },
  restoreBtnTablet: {
    marginTop: 24,
    borderRadius: 12,
    paddingHorizontal: 60,
    paddingVertical: 22,
  },
  restoreBtnText: {
    color: '#3887fd',
    fontWeight: 'bold',
  },
  restoreBtnTextTablet: {
    fontSize: 19,
  },

  statusPill: {
    alignSelf: 'center',
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#e8f0fe',
  },
  statusPro: { backgroundColor: '#e3f7ea' },
  statusFree: { backgroundColor: '#e8f0fe' },
  statusText: { color: '#222', fontWeight: '600' },

  noPackages: {
    color: '#888',
    fontSize: 15,
    textAlign: 'center',
    marginVertical: 20,
  },
  noPackagesTablet: {
    fontSize: 20,
    marginVertical: 36,
  },

  disclaimer: {
    fontSize: 12,
    color: '#aaa',
    textAlign: 'center',
    marginTop: 25,
  },
  disclaimerTablet: {
    fontSize: 16,
    marginTop: 40,
  },
});
