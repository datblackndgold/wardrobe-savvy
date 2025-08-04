import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
  Alert,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import Purchases, { PurchasesPackage, PurchasesOffering } from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';

export default function SubscriptionScreen() {
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [loading, setLoading] = useState(true);
  const [subStatus, setSubStatus] = useState<string>('Unknown');
  const navigation = useNavigation();
  const route = useRoute();

  // Always check for entitlement 'Pro' (capital P)
  const fetchSubStatus = async () => {
    try {
      // @ts-ignore
      const info = await Purchases.getCustomerInfo();
      if (info.entitlements.active['Pro']) {
        setSubStatus('Active');
      } else {
        setSubStatus('Not Active');
      }
    } catch {
      setSubStatus('Unknown');
    }
  };

  useEffect(() => {
    const fetchOfferings = async () => {
      try {
        // @ts-ignore
        const offerings = await Purchases.getOfferings();
        if (offerings?.current) {
          setOffering(offerings.current);
        } else {
          Alert.alert('No active subscriptions found.');
        }
      } catch (e) {
        Alert.alert('Error fetching subscription info.');
      } finally {
        setLoading(false);
      }
    };
    fetchOfferings();
    fetchSubStatus();
  }, []);

  // Callback to unlock Pro status in parent screen after successful purchase/restore
  const callOnProUpgrade = () => {
    if (route.params && typeof route.params.onProUpgrade === "function") {
      route.params.onProUpgrade();
    }
  };

  const handlePurchase = async (pack: PurchasesPackage) => {
    try {
      // @ts-ignore
      const purchaseResult = await Purchases.purchasePackage(pack);
      if (!purchaseResult?.customerInfo) {
        Alert.alert('Purchase error', 'No customer info returned.');
        return;
      }
      const { customerInfo } = purchaseResult;
      const isPro = !!customerInfo.entitlements?.active['Pro'];
      if (isPro) {
        callOnProUpgrade();
        setSubStatus('Active');
        Alert.alert('Success!', 'You now have Pro access.', [
          { text: 'Continue', onPress: () => navigation.goBack() }
        ]);
      } else {
        setSubStatus('Not Active');
        Alert.alert('Purchase error', 'Pro access not granted.');
      }
    } catch (e: any) {
      if (!e.userCancelled) {
        Alert.alert('Purchase Error', e.message);
      }
    }
  };

  const handleRestore = async () => {
    try {
      // @ts-ignore
      const restoreResult = await Purchases.restorePurchases();
      if (!restoreResult?.customerInfo) {
        Alert.alert('Restore error', 'No customer info returned.');
        return;
      }
      const { customerInfo } = restoreResult;
      const isPro = !!customerInfo.entitlements?.active['Pro'];
      if (isPro) {
        callOnProUpgrade();
        setSubStatus('Active');
        Alert.alert('Restored', 'Your Pro access has been restored.', [
          { text: 'Continue', onPress: () => navigation.goBack() }
        ]);
      } else {
        setSubStatus('Not Active');
        Alert.alert('Not Subscribed', 'No active subscription found.');
      }
    } catch (e: any) {
      Alert.alert('Restore Failed', e.message);
    }
  };

  const checkSubscriptionStatus = async () => {
    fetchSubStatus();
    try {
      // @ts-ignore
      const info = await Purchases.getCustomerInfo();
      if (info.entitlements.active['Pro']) {
        Alert.alert('Subscription Active', 'You have an active Pro subscription!');
      } else {
        Alert.alert('No Subscription', 'You do not have an active subscription.');
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to fetch subscription status.');
    }
  };

  // Floating Back Button
  const BackButton = () => (
    <TouchableOpacity
      style={styles.backButton}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      <Ionicons name="arrow-back" size={28} color="#222" />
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
    <ScrollView contentContainerStyle={styles.container}>
      <BackButton />
      <View style={[styles.headerSection, { marginTop: 36 }]}>
        <Ionicons name="star" size={52} color="#3887fd" style={{ marginBottom: 8 }} />
        <Text style={styles.title}>Unlock Wardrobe Savvy Pro</Text>
        <Text style={styles.subtitle}>7-Day Free Trial • Cancel Anytime</Text>
      </View>

      <View style={styles.featuresList}>
        <Text style={styles.featureItem}>✔️ Unlimited favorites & outfits</Text>
        <Text style={styles.featureItem}>✔️ Unlimited calendar planning</Text>
        <Text style={styles.featureItem}>✔️ Advanced AI outfit suggestions</Text>
        <Text style={styles.featureItem}>✔️ Priority support & early access</Text>
      </View>

      {offering?.availablePackages?.length ? (
        offering.availablePackages.map((pack) => (
          <View key={pack.identifier} style={styles.card}>
            <Text style={styles.packageTitle}>{pack.product.title}</Text>
            <Text style={styles.packageDesc}>{pack.product.description}</Text>
            <Text style={styles.packagePrice}>{pack.product.priceString}</Text>
            <TouchableOpacity
              style={styles.upgradeButton}
              onPress={() => handlePurchase(pack)}
            >
              <Text style={styles.upgradeButtonText}>
                {pack.product.introPrice ? 'Start Free Trial' : 'Go Pro'}
              </Text>
            </TouchableOpacity>
          </View>
        ))
      ) : (
        <Text style={styles.noPackages}>
          No subscription options available right now. Please check back soon.
        </Text>
      )}

      <TouchableOpacity style={styles.restoreBtn} onPress={handleRestore}>
        <Text style={styles.restoreBtnText}>Restore Purchase</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.checkBtn} onPress={checkSubscriptionStatus}>
        <Text style={styles.checkBtnText}>Check Subscription Status</Text>
      </TouchableOpacity>
      <Text style={styles.statusLabel}>
        Current Status: <Text style={styles.statusText}>{subStatus}</Text>
      </Text>

      <Text style={styles.disclaimer}>
        After your 7-day trial, your subscription will automatically continue unless canceled.
        You can manage or cancel anytime in your app store account.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 18,
    backgroundColor: '#f9f9f9',
    paddingBottom: 60,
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
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerSection: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#222',
  },
  subtitle: {
    fontSize: 15,
    color: '#3887fd',
    fontWeight: '600',
  },
  featuresList: {
    backgroundColor: '#f0f4fc',
    borderRadius: 10,
    padding: 15,
    marginVertical: 12,
    borderWidth: 1,
    borderColor: '#e2eafc',
  },
  featureItem: {
    fontSize: 15,
    color: '#444',
    marginVertical: 3,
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
  packageTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#3887fd',
  },
  packageDesc: {
    fontSize: 14,
    color: '#555',
  },
  packagePrice: {
    fontSize: 16,
    fontWeight: '600',
    color: '#222',
  },
  upgradeButton: {
    backgroundColor: '#3887fd',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  upgradeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  restoreBtn: {
    marginTop: 12,
    alignSelf: 'center',
    backgroundColor: '#f0f4fc',
    borderRadius: 7,
    paddingHorizontal: 30,
    paddingVertical: 10,
  },
  restoreBtnText: {
    color: '#3887fd',
    fontWeight: 'bold',
  },
  checkBtn: {
    marginTop: 14,
    alignSelf: 'center',
    backgroundColor: '#3887fd',
    borderRadius: 7,
    padding: 12,
  },
  checkBtnText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  statusLabel: { fontSize: 14, color: '#666', textAlign: 'center', marginTop: 9 },
  statusText: { fontWeight: 'bold', color: '#3887fd', fontSize: 15 },
  disclaimer: { fontSize: 12, color: '#aaa', textAlign: 'center', marginTop: 25 },
  noPackages: {
    color: '#888',
    fontSize: 15,
    textAlign: 'center',
    marginVertical: 20,
  },
});
