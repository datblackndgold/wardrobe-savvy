import React, { useState } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Dimensions,
  Linking, // <-- Added Linking here
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { auth } from '../firebase.ts';
import { signOut } from 'firebase/auth/cordova';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types.ts';
import { images } from '../../assets/images.ts';

// Responsive check
const isTablet = Dimensions.get('window').width >= 768;

type HomeScreenNav = NativeStackNavigationProp<RootStackParamList, 'Home'>;

export default function HomeScreen() {
  const navigation = useNavigation<HomeScreenNav>();
  const [loading, setLoading] = useState(false);

  const handleLogout = () => {
    Alert.alert('Confirm Logout', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          setLoading(true);
          try {
            await signOut(auth);
          } catch (error: any) {
            Alert.alert('Logout Failed', error.message);
          } finally {
            setLoading(false);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={[
        styles.container,
        isTablet && styles.containerTablet,
      ]}>
        <Image source={images.splashArt} style={[styles.banner, isTablet && styles.bannerTablet]} />

        <Text style={[styles.title, isTablet && styles.titleTablet]}>
          Welcome to Wardrobe Savvy
        </Text>
        <Text style={[styles.subtitle, isTablet && styles.subtitleTablet]}>
          Where AI meets your style ✨
        </Text>

        <View style={[styles.buttonGroup, isTablet && styles.buttonGroupTablet]}>
          <TouchableOpacity
            style={[styles.actionButton, isTablet && styles.actionButtonTablet]}
            onPress={() => navigation.navigate('AddItem')}
          >
            <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>👕 Add New Item</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, isTablet && styles.actionButtonTablet]}
            onPress={() => navigation.navigate('Wardrobe')}
          >
            <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>👚 View Wardrobe</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, isTablet && styles.actionButtonTablet]}
            onPress={() => navigation.navigate('OutfitSuggestions')}
          >
            <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>🤖 Suggested Outfits</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, isTablet && styles.actionButtonTablet]}
            onPress={() => navigation.navigate('CalendarPlanner')}
          >
            <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>🗓️ Outfit Calendar</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, isTablet && styles.actionButtonTablet]}
            onPress={() => navigation.navigate('Favorites')}
          >
            <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>❤️ Favorites</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, isTablet && styles.actionButtonTablet]}
            onPress={() => navigation.navigate('ProfileSetup')}
          >
            <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>👤 Profile Setup</Text>
          </TouchableOpacity>

          {/* --- NEW SUBSCRIBE BUTTON --- */}
          <TouchableOpacity
            style={[styles.subscriptionButton, isTablet && styles.subscriptionButtonTablet]}
            onPress={() => navigation.navigate('Subscription')}
          >
            <Text style={[styles.subscriptionButtonText, isTablet && styles.subscriptionButtonTextTablet]}>
              ✨ Go Pro (Subscribe)
            </Text>
          </TouchableOpacity>
          {/* --------------------------- */}

          <TouchableOpacity
            disabled={loading}
            style={[
              styles.actionButton,
              styles.logoutButton,
              isTablet && styles.actionButtonTablet,
              loading && { opacity: 0.5 },
            ]}
            onPress={handleLogout}
          >
            <Text style={[styles.buttonText, isTablet && styles.buttonTextTablet]}>🚪 Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Terms of Use and Privacy Policy links */}
        <View style={styles.linksContainer}>
          <TouchableOpacity
            onPress={() =>
              Linking.openURL('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')
            }
          >
            <Text style={styles.linkText}>
              Terms of Use
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              Linking.openURL('hhttps://odd-minnow-ae2.notion.site/Privacy-Policy-2390e065a90c80429d34e87d5e0f64dd')
            }
            style={{ marginTop: 8 }}
          >
            <Text style={styles.linkText}>
              Privacy Policy
            </Text>
          </TouchableOpacity>
        </View>
        {/* --- END LINKS --- */}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    padding: 20,
    paddingBottom: 40,
  },
  containerTablet: {
    paddingHorizontal: 80,
    paddingTop: 60,
    paddingBottom: 80,
  },
  banner: {
    width: '100%',
    height: 150,
    resizeMode: 'cover',
    borderRadius: 12,
    marginBottom: 20,
  },
  bannerTablet: {
    height: 240,
    marginBottom: 32,
    borderRadius: 18,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 6,
    textAlign: 'center',
  },
  titleTablet: {
    fontSize: 36,
    marginBottom: 14,
  },
  subtitle: {
    fontSize: 15,
    color: '#666',
    marginBottom: 20,
    textAlign: 'center',
  },
  subtitleTablet: {
    fontSize: 22,
    marginBottom: 36,
  },
  buttonGroup: {
    width: '100%',
  },
  buttonGroupTablet: {
    marginTop: 16,
    width: '80%',
    alignSelf: 'center',
  },
  actionButton: {
    backgroundColor: '#3887fd',
    paddingVertical: 14,
    borderRadius: 10,
    marginBottom: 12,
    alignItems: 'center',
    elevation: 2,
  },
  actionButtonTablet: {
    paddingVertical: 22,
    borderRadius: 16,
    marginBottom: 20,
    minWidth: 350,
    alignSelf: 'center',
  },
  subscriptionButton: {
    backgroundColor: '#FF9800',
    paddingVertical: 14,
    borderRadius: 10,
    marginBottom: 12,
    alignItems: 'center',
    elevation: 2,
    marginTop: 6,
  },
  subscriptionButtonTablet: {
    paddingVertical: 22,
    borderRadius: 16,
    marginBottom: 24,
    minWidth: 350,
    alignSelf: 'center',
  },
  subscriptionButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    letterSpacing: 0.2,
  },
  subscriptionButtonTextTablet: {
    fontSize: 22,
    letterSpacing: 0.6,
  },
  logoutButton: {
    backgroundColor: '#D32F2F',
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  buttonTextTablet: {
    fontSize: 22,
    letterSpacing: 0.3,
  },
  linksContainer: {
    marginTop: 32,
    marginBottom: 18,
    alignItems: 'center',
  },
  linkText: {
    color: '#3887fd',
    textDecorationLine: 'underline',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.15,
  },
});
