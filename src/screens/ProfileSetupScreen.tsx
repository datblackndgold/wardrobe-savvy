// src/screens/ProfileSetupScreen.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
  ScrollView,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Picker } from '@react-native-picker/picker';
import { auth, db } from '../firebase.ts';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import {
  onAuthStateChanged,
  deleteUser,
  type User,
} from 'firebase/auth';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types.ts';
import { useTheme } from '../context/ThemeContext.tsx';

const STYLE_OPTIONS = [
  'Minimalist', 'Streetwear', 'Athleisure', 'Classic', 'Business',
  'Bohemian', 'Sporty', 'Formal', 'Trendy', 'Vintage', 'Preppy',
  'Punk', 'Y2K', 'Goth', 'Outdoorsy', 'Casual', 'Artsy',
];

const SKIN_TONES = [
  'Fair', 'Light', 'Medium', 'Olive', 'Tan', 'Brown', 'Dark', 'Deep',
];

const BODY_TYPES = [
  'Ectomorph (Lean)', 'Mesomorph (Muscular)', 'Endomorph (Curvy)', 'Athletic',
  'Petite', 'Tall', 'Plus Size', 'Slim Thick', 'Broad Shoulders',
  'Pear-Shaped', 'Hourglass', 'Rectangle', 'Inverted Triangle',
];

type Props = {
  navigation?: NativeStackNavigationProp<RootStackParamList, 'ProfileSetup'>;
};

type ProfilePayload = {
  skinTone: string;
  bodyType: string;
  preferredStyles: string[];
};

export default function ProfileSetupScreen({ navigation }: Props) {
  const theme = useTheme();
  const nav = navigation ?? (useNavigation() as any);

  const [skinTone, setSkinTone] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [preferredStyles, setPreferredStyles] = useState<string[]>([]);

  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const H_PAD = useMemo(() => 16, []);

  // ---- AUTH LISTENER ----
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user ?? null);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // ---- LOAD PROFILE (post-auth) ----
  const loadProfile = useCallback(async (uid: string) => {
    try {
      setLoading(true);
      const ref = doc(db, 'users', uid);
      const snap = await getDoc(ref);

      if (snap.exists()) {
        const data = snap.data() || {};
        setSkinTone(typeof data.skinTone === 'string' ? data.skinTone : '');
        setBodyType(typeof data.bodyType === 'string' ? data.bodyType : '');
        setPreferredStyles(Array.isArray(data.preferredStyles) ? data.preferredStyles : []);
      } else {
        // Create base doc so future saves can merge safely
        await setDoc(
          ref,
          {
            skinTone: '',
            bodyType: '',
            preferredStyles: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    } catch (err: any) {
      console.error('Load profile failed RAW:', err);
      console.error('Load profile failed code:', err?.code, 'message:', err?.message);
      console.error('Load profile stack:', err?.stack);
      Alert.alert('Error', 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && currentUser?.uid) {
      loadProfile(currentUser.uid);
    } else if (authReady && !currentUser) {
      setLoading(false);
      // Navigate to nested Auth->Login instead of a top-level 'Login'
      Alert.alert('Not signed in', 'Please log in to complete your style profile.', [
        {
          text: 'OK',
          onPress: () =>
            nav.reset?.({
              index: 0,
              routes: [{ name: 'Auth', params: { screen: 'Login' } }],
            }),
        },
      ]);
    }
  }, [authReady, currentUser, loadProfile, nav]);

  // ---- UI helpers ----
  const toggleStyle = (style: string) => {
    setPreferredStyles((prev) =>
      prev.includes(style) ? prev.filter((s) => s !== style) : [...prev, style]
    );
  };

  // ---- SAVE PROFILE ----
  const saveProfile = async () => {
    if (!currentUser?.uid) {
      Alert.alert('Not signed in', 'Please log in before saving your profile.');
      return;
    }
    if (!skinTone || !bodyType) {
      Alert.alert('Missing Info', 'Please select both skin tone and body type.');
      return;
    }
    try {
      setSaving(true);
      const payload: ProfilePayload = {
        skinTone,
        bodyType,
        preferredStyles: Array.isArray(preferredStyles) ? preferredStyles : [],
      };

      await setDoc(
        doc(db, 'users', currentUser.uid),
        {
          ...payload,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      Alert.alert('Success', 'Your profile has been saved.', [
        { text: 'OK', onPress: () => (nav.canGoBack?.() ? nav.goBack() : null) },
      ]);
    } catch (err: any) {
      console.error('Save profile failed:', err?.code, err?.message, err);
      const code = err?.code || '';
      if (code === 'permission-denied') {
        Alert.alert(
          'Permission denied',
          'Your account is not allowed to update this profile. Check Firestore rules for /users/{uid}.'
        );
      } else if (code === 'unauthenticated') {
        Alert.alert('Not signed in', 'Please log in again and try saving.');
      } else if (code === 'unavailable') {
        Alert.alert('Network issue', 'Network unavailable. Please try again later.');
      } else {
        Alert.alert('Error', 'Failed to save profile.');
      }
    } finally {
      setSaving(false);
    }
  };

  // ---- RESET ----
  const handleReset = () => {
    setSkinTone('');
    setBodyType('');
    setPreferredStyles([]);
    Alert.alert('Reset', 'Your selections have been cleared.');
  };

  // ---- DELETE ACCOUNT ----
  const handleDeleteAccount = async () => {
    if (!currentUser?.uid) {
      Alert.alert('Error', 'No user is currently signed in.');
      return;
    }
    try {
      await deleteDoc(doc(db, 'users', currentUser.uid));
      await deleteUser(currentUser); // may require recent login
      Alert.alert('Account Deleted', 'Your account has been removed.', [
        {
          text: 'OK',
          onPress: () =>
            nav.reset?.({
              index: 0,
              routes: [{ name: 'Auth', params: { screen: 'Login' } }],
            }),
        },
      ]);
    } catch (error: any) {
      console.error('Delete account error:', error?.code, error?.message);
      Alert.alert('Error', 'Re-authentication required before deletion.');
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete Your Account?',
      'This will permanently delete your account and all data.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: handleDeleteAccount },
      ]
    );
  };

  // ---------- Header ----------
  const Header = () => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: H_PAD,
        paddingTop: theme.spacing(1),
        paddingBottom: theme.spacing(1.5),
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: withAlpha(theme.colors.muted, 0.4),
        backgroundColor: theme.colors.white,
      }}
    >
      <TouchableOpacity
        onPress={() => nav.goBack()}
        style={{
          width: 44, height: 44, borderRadius: 22,
          alignItems: 'center', justifyContent: 'center',
          marginRight: theme.spacing(1),
          backgroundColor: withAlpha(theme.colors.textSecondary, 0.08),
        }}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={22} color={theme.colors.textPrimary} />
      </TouchableOpacity>

      <View style={{ flex: 1 }}>
        <Text style={[theme.textStyles.h2, { color: theme.colors.textPrimary, fontWeight: '700' }]}>
          Complete Your Style Profile
        </Text>
        <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary, marginTop: 2 }]}>
          Tailor picks to your tones & fit
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );

  // ---------- Loading ----------
  if (loading || !authReady) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' }}
        edges={['top', 'left', 'right']}
      >
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <Header />
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: H_PAD, paddingTop: theme.spacing(2), paddingBottom: theme.spacing(4) }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Skin Tone */}
          <Text style={[theme.textStyles.h3, { color: theme.colors.textPrimary, fontWeight: '600', marginBottom: 6 }]}>
            Skin Tone
          </Text>
          <View
            style={{
              backgroundColor: theme.colors.cardBackground,
              borderRadius: theme.radius.md,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(theme.colors.muted, 0.25),
              overflow: 'hidden',
              marginBottom: theme.spacing(2),
            }}
          >
            <Picker
              selectedValue={skinTone}
              onValueChange={(val) => {
                console.log('[ProfileSetup] skinTone changed →', val);
                setSkinTone(val);
              }}
              // Ensure text is visible on both platforms (Android especially)
              style={{ color: theme.colors.textPrimary }}
              dropdownIconColor={theme.colors.textSecondary}
              mode="dropdown"            // Android: dropdown vs. full-screen dialog
              prompt="Select Skin Tone"  // Android
            >
              <Picker.Item
                label="Select Skin Tone"
                value=""
                color={withAlpha(theme.colors.textSecondary, 0.9)}
              />
              {SKIN_TONES.map((tone) => (
                <Picker.Item
                  key={tone}
                  label={tone}
                  value={tone}
                  color={theme.colors.textPrimary}
                />
              ))}
            </Picker>
          </View>

          {/* Body Type */}
          <Text style={[theme.textStyles.h3, { color: theme.colors.textPrimary, fontWeight: '600', marginBottom: 6 }]}>
            Body Type
          </Text>
          <View
            style={{
              backgroundColor: theme.colors.cardBackground,
              borderRadius: theme.radius.md,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(theme.colors.muted, 0.25),
              overflow: 'hidden',
              marginBottom: theme.spacing(2),
            }}
          >
            <Picker
              selectedValue={bodyType}
              onValueChange={(val) => {
                console.log('[ProfileSetup] bodyType changed →', val);
                setBodyType(val);
              }}
              style={{ color: theme.colors.textPrimary }}
              dropdownIconColor={theme.colors.textSecondary}
              mode="dropdown"
              prompt="Select Body Type"
            >
              <Picker.Item
                label="Select Body Type"
                value=""
                color={withAlpha(theme.colors.textSecondary, 0.9)}
              />
              {BODY_TYPES.map((type) => (
                <Picker.Item
                  key={type}
                  label={type}
                  value={type}
                  color={theme.colors.textPrimary}
                />
              ))}
            </Picker>
          </View>

          {/* (Optional) Debug readout — remove once verified */}
          <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary, marginBottom: theme.spacing(1) }]}>
            Selected: {skinTone || '—'} / {bodyType || '—'}
          </Text>

          {/* Preferred Styles */}
          <View style={{ marginBottom: theme.spacing(1) }}>
            <Text style={[theme.textStyles.h3, { color: theme.colors.textPrimary, fontWeight: '600' }]}>
              Preferred Styles
            </Text>
            <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>
              Tap to select multiple
            </Text>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: theme.spacing(2) }}>
            {STYLE_OPTIONS.map((style) => {
              const selected = preferredStyles.includes(style);
              return (
                <TouchableOpacity
                  key={style}
                  onPress={() => toggleStyle(style)}
                  activeOpacity={0.9}
                  style={[
                    {
                      minHeight: 40,
                      paddingHorizontal: 14,
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: theme.colors.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.colors.white,
                    },
                    selected && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
                    theme.shadow.sm,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={style}
                >
                  <Text
                    style={[
                      theme.textStyles.small,
                      { fontWeight: '700', color: theme.colors.primary },
                      selected && { color: theme.colors.white },
                    ]}
                  >
                    {style}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Actions */}
          <View style={{ marginTop: theme.spacing(2), gap: 12 }}>
            <PrimaryButton
              label={saving ? 'Saving…' : 'Save Profile'}
              onPress={saveProfile}
              disabled={saving || !authReady || !currentUser?.uid}
            />
            <SecondaryButton label="Reset" onPress={handleReset} disabled={saving} />
            <DangerButton label="Delete My Account" onPress={confirmDelete} />
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

// ---------- Reusable Buttons ----------
function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        },
        theme.shadow.md,
        disabled && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function SecondaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          borderRadius: theme.radius.lg,
          backgroundColor: withAlpha(theme.colors.muted, 0.08),
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: withAlpha(theme.colors.muted, 0.25),
        },
        disabled && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.textPrimary }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function DangerButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.danger,
          alignItems: 'center',
          justifyContent: 'center',
        },
        theme.shadow.sm,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ---------- tiny util ----------
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
