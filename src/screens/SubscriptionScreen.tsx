import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
  Alert,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import Purchases, { PurchasesPackage, PurchasesOffering } from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';

// iPad/tablet detection
const screenWidth = Dimensions.get('window').width;
const isTablet = screenWidth >= 768;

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
        <Text style={[styles.subtitle, isTablet && styles.subtitleTablet]}>7-Day Free Trial • Cancel Anytime</Text>
      </View>

      <View style={[styles.featuresList, isTablet && styles.featuresListTablet]}>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Unlimited favorites & outfits</Text>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Unlimited calendar planning</Text>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Advanced AI outfit suggestions</Text>
        <Text style={[styles.featureItem, isTablet && styles.featureItemTablet]}>✔️ Priority support & early access</Text>
      </View>

      {offering?.availablePackages?.length ? (
        offering.availablePackages.map((pack) => (
          <View key={pack.identifier} style={[styles.card, isTablet && styles.cardTablet]}>
            <Text style={[styles.packageTitle, isTablet && styles.packageTitleTablet]}>{pack.product.title}</Text>
            <Text style={[styles.packageDesc, isTablet && styles.packageDescTablet]}>{pack.product.description}</Text>
            <Text style={[styles.packagePrice, isTablet && styles.packagePriceTablet]}>{pack.product.priceString}</Text>
            <TouchableOpacity
              style={[styles.upgradeButton, isTablet && styles.upgradeButtonTablet]}
              onPress={() => handlePurchase(pack)}
            >
              <Text style={[styles.upgradeButtonText, isTablet && styles.upgradeButtonTextTablet]}>
                {pack.product.introPrice ? 'Start Free Trial' : 'Go Pro'}
              </Text>
            </TouchableOpacity>
          </View>
        ))
      ) : (
        <Text style={[styles.noPackages, isTablet && styles.noPackagesTablet]}>
          No subscription options available right now. Please check back soon.
        </Text>
      )}

      <TouchableOpacity style={[styles.restoreBtn, isTablet && styles.restoreBtnTablet]} onPress={handleRestore}>
        <Text style={[styles.restoreBtnText, isTablet && styles.restoreBtnTextTablet]}>Restore Purchase</Text>
      </TouchableOpacity>

      <TouchableOpacity style={[styles.checkBtn, isTablet && styles.checkBtnTablet]} onPress={checkSubscriptionStatus}>
        <Text style={[styles.checkBtnText, isTablet && styles.checkBtnTextTablet]}>Check Subscription Status</Text>
      </TouchableOpacity>
      <Text style={[styles.statusLabel, isTablet && styles.statusLabelTablet]}>
        Current Status: <Text style={[styles.statusText, isTablet && styles.statusTextTablet]}>{subStatus}</Text>
      </Text>

      <Text style={[styles.disclaimer, isTablet && styles.disclaimerTablet]}>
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
  cardTablet: {
    borderRadius: 22,
    padding: 32,
    marginBottom: 32,
  },
  packageTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#3887fd',
  },
  packageTitleTablet: {
    fontSize: 24,
  },
  packageDesc: {
    fontSize: 14,
    color: '#555',
    marginTop: 4,
    marginBottom: 2,
  },
  packageDescTablet: {
    fontSize: 19,
    marginTop: 10,
  },
  packagePrice: {
    fontSize: 16,
    fontWeight: '600',
    color: '#222',
  },
  packagePriceTablet: {
    fontSize: 22,
  },
  upgradeButton: {
    backgroundColor: '#3887fd',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  upgradeButtonTablet: {
    borderRadius: 12,
    paddingVertical: 22,
    marginTop: 18,
  },
  upgradeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  upgradeButtonTextTablet: {
    fontSize: 22,
  },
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
  checkBtn: {
    marginTop: 14,
    alignSelf: 'center',
    backgroundColor: '#3887fd',
    borderRadius: 7,
    padding: 12,
  },
  checkBtnTablet: {
    marginTop: 22,
    borderRadius: 12,
    padding: 20,
  },
  checkBtnText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  checkBtnTextTablet: {
    fontSize: 18,
  },
  statusLabel: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginTop: 9,
  },
  statusLabelTablet: {
    fontSize: 19,
    marginTop: 18,
  },
  statusText: {
    fontWeight: 'bold',
    color: '#3887fd',
    fontSize: 15,
  },
  statusTextTablet: {
    fontSize: 20,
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
});
