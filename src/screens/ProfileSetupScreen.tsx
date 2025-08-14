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
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import { getAuth, deleteUser } from 'firebase/auth';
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

export default function ProfileSetupScreen({ navigation }: Props) {
  const theme = useTheme();
  const nav = navigation ?? (useNavigation() as any);

  const [skinTone, setSkinTone] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [preferredStyles, setPreferredStyles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const H_PAD = useMemo(() => (/* phone vs tablet padding */ 16), []);

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');
      const docRef = doc(db, 'users', uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data() || {};
        setSkinTone(data.skinTone || '');
        setBodyType(data.bodyType || '');
        setPreferredStyles(Array.isArray(data.preferredStyles) ? data.preferredStyles : []);
      }
    } catch (err) {
      Alert.alert('Error', 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const toggleStyle = (style: string) => {
    setPreferredStyles(prev =>
      prev.includes(style) ? prev.filter(s => s !== style) : [...prev, style]
    );
  };

  const saveProfile = async () => {
    if (!skinTone || !bodyType) {
      Alert.alert('Missing Info', 'Please select both skin tone and body type.');
      return;
    }
    try {
      setSaving(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');
      await setDoc(
        doc(db, 'users', uid),
        { skinTone, bodyType, preferredStyles },
        { merge: true }
      );
      Alert.alert('Success', 'Your profile has been saved.', [
        { text: 'OK', onPress: () => nav.canGoBack?.() ? nav.goBack() : null },
      ]);
    } catch (err) {
      Alert.alert('Error', 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSkinTone('');
    setBodyType('');
    setPreferredStyles([]);
    Alert.alert('Reset', 'Your selections have been cleared.');
  };

  const handleDeleteAccount = async () => {
    try {
      const user = getAuth().currentUser;
      if (!user) {
        Alert.alert('Error', 'No user is currently signed in.');
        return;
      }
      await deleteDoc(doc(db, 'users', user.uid));
      await deleteUser(user);
      Alert.alert('Account Deleted', 'Your account has been removed.', [
        { text: 'OK', onPress: () => nav.reset?.({ index: 0, routes: [{ name: 'Login' }] }) },
      ]);
    } catch (error) {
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

  if (loading) {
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
              onValueChange={setSkinTone}
              dropdownIconColor={theme.colors.textSecondary}
            >
              <Picker.Item label="Select Skin Tone" value="" />
              {SKIN_TONES.map((tone) => (
                <Picker.Item key={tone} label={tone} value={tone} />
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
              onValueChange={setBodyType}
              dropdownIconColor={theme.colors.textSecondary}
            >
              <Picker.Item label="Select Body Type" value="" />
              {BODY_TYPES.map((type) => (
                <Picker.Item key={type} label={type} value={type} />
              ))}
            </Picker>
          </View>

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
            <PrimaryButton label={saving ? 'Saving…' : 'Save Profile'} onPress={saveProfile} disabled={saving} />
            <SecondaryButton label="Reset" onPress={handleReset} disabled={saving} />
            <DangerButton label="Delete My Account" onPress={confirmDelete} />
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

// ---------- Reusable Buttons (consistent ≥48pt targets) ----------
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
