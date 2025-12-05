// src/screens/ProfileScreen.tsx
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Image,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
  doc,
  onSnapshot,
  Timestamp,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import * as ImagePicker from "expo-image-picker";

import { auth, db, storage } from "../firebase.ts";
import { useTheme } from "../context/ThemeContext.tsx";
import { useNavigation } from "@react-navigation/native";
import { ensureProfile } from "../utils/ensureProfile.ts";

/* ---------- Types ---------- */

type GProfile = {
  displayName?: string;
  photoURL?: string;
  level?: number;
  xp?: number;
  badges?: string[];
  joinDate?: Timestamp; // explicit join date
  createdAt?: Timestamp; // fallback if joinDate missing
  counters?: Record<string, number>;
  streakCount?: number;
  lastActionDate?: string | null;
  updatedAt?: Timestamp;
};

/* ---------- Screen ---------- */

export default function ProfileScreen() {
  const theme = useTheme();
  const nav = useNavigation<any>();
  const [gProfile, setGProfile] = useState<GProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [ensuring, setEnsuring] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const H_PAD = useMemo(() => 16, []);
  const uid = auth.currentUser?.uid ?? null;

  /* ----- Subscribe to user doc ----- */

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }
    console.log("[ProfileScreen] listening to users/", uid);
    const ref = doc(db, "users", uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        setGProfile(snap.exists() ? (snap.data() as GProfile) : null);
        setLoading(false);
      },
      (err) => {
        console.log("[ProfileScreen] onSnapshot error:", err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [uid]);

  /* ----- Ensure profile doc exists ----- */

  const handleEnsure = async () => {
    if (!uid) return;
    try {
      setEnsuring(true);
      await ensureProfile(); // will create /users/{uid} with joinDate, level, xp, etc.
      Alert.alert("Profile ready", "Your profile, XP and badges are now set up.");
    } catch (e: any) {
      console.log("[ProfileScreen] ensureProfile error:", e);
      Alert.alert(
        "Error",
        e?.message || "Could not create your profile. Please try again."
      );
    } finally {
      setEnsuring(false);
    }
  };

  /* ----- Avatar change (pick photo + upload) ----- */

  const handleChangePhoto = async () => {
    if (!uid) {
      Alert.alert("Profile", "Please sign in to change your photo.");
      return;
    }

    try {
      setAvatarUploading(true);

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Permission required",
          "Please allow access to your photos to set a profile picture."
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const uri = result.assets[0].uri;
      const response = await fetch(uri);
      const blob: any = await response.blob();

      const path = `profilePhotos/${uid}.jpg`;
      const ref = storageRef(storage, path);

      await uploadBytes(ref, blob, { contentType: "image/jpeg" });
      const photoURL = await getDownloadURL(ref);

      // Update Firestore user document
      await updateDoc(doc(db, "users", uid), {
        photoURL,
        updatedAt: serverTimestamp(),
      }).catch((e) => {
        console.log("[ProfileScreen] updateDoc photoURL error:", e);
      });

      // Best-effort: update Auth profile if available
      try {
        const currentUser = auth.currentUser as any;
        if (currentUser?.updateProfile) {
          await currentUser.updateProfile({ photoURL });
        }
      } catch (e) {
        console.log("[ProfileScreen] auth.updateProfile error:", e);
      }

      Alert.alert("Profile photo updated", "Your profile picture has been changed.");
    } catch (e: any) {
      console.log("[ProfileScreen] handleChangePhoto error:", e);
      Alert.alert(
        "Error",
        e?.message || "Could not update your profile picture. Please try again."
      );
    } finally {
      setAvatarUploading(false);
    }
  };

  /* ----- Header ----- */

  const Header = () => (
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
        onPress={() => nav.goBack()}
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
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={22} color={theme.colors.textPrimary} />
      </TouchableOpacity>

      <View style={{ flex: 1 }}>
        <Text
          style={[
            theme.textStyles.h2,
            { color: theme.colors.textPrimary, fontWeight: "700" },
          ]}
        >
          Profile & Badges
        </Text>
        <Text
          style={[
            theme.textStyles.small,
            { color: theme.colors.textSecondary, marginTop: 2 },
          ]}
        >
          Track your level, XP, streaks, and badges
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );

  /* ----- No user (not signed in) ----- */

  if (!uid) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: theme.colors.background }}
        edges={["top", "left", "right"]}
      >
        <StatusBar barStyle="dark-content" />
        <Header />
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={[
              theme.textStyles.body,
              { color: theme.colors.textSecondary, textAlign: "center" },
            ]}
          >
            Please sign in (or use Guest Mode) to view your profile.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  /* ----- Main render ----- */

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      edges={["top", "left", "right"]}
    >
      <StatusBar barStyle="dark-content" />
      <Header />

      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: H_PAD,
            paddingTop: theme.spacing(2),
            paddingBottom: theme.spacing(4),
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* If no doc yet, allow one-tap create */}
          {!gProfile ? (
            <View
              style={{
                padding: 14,
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.white,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: withAlpha(theme.colors.muted, 0.25),
                marginBottom: theme.spacing(2),
              }}
            >
              <Text
                style={[
                  theme.textStyles.h3,
                  {
                    fontWeight: "700",
                    color: theme.colors.textPrimary,
                    marginBottom: 6,
                  },
                ]}
              >
                Create Profile
              </Text>
              <Text
                style={[
                  theme.textStyles.small,
                  { color: theme.colors.textSecondary, marginBottom: 10 },
                ]}
              >
                We’ll set up your XP, level, streaks, and badges.
              </Text>
              <PrimaryButton
                label={ensuring ? "Creating…" : "Create Profile"}
                onPress={handleEnsure}
                disabled={ensuring}
              />
            </View>
          ) : (
            <>
              {/* Top card with avatar + name */}
              <View
                style={{
                  padding: 16,
                  borderRadius: theme.radius.lg,
                  backgroundColor: theme.colors.white,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: withAlpha(theme.colors.muted, 0.25),
                  marginBottom: theme.spacing(2),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <TouchableOpacity
                  onPress={handleChangePhoto}
                  activeOpacity={0.85}
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 32,
                    backgroundColor: withAlpha(theme.colors.muted, 0.2),
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(theme.colors.muted, 0.35),
                  }}
                >
                  {gProfile.photoURL ? (
                    <Image
                      source={{ uri: gProfile.photoURL }}
                      style={{ width: 64, height: 64 }}
                    />
                  ) : (
                    <Ionicons
                      name="person"
                      size={28}
                      color={theme.colors.textSecondary}
                    />
                  )}
                  {avatarUploading && (
                    <View
                      style={{
                        ...StyleSheet.absoluteFillObject,
                        backgroundColor: "rgba(0,0,0,0.35)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <ActivityIndicator color="#fff" />
                    </View>
                  )}
                </TouchableOpacity>

                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      theme.textStyles.h3,
                      { fontWeight: "700", color: theme.colors.textPrimary },
                    ]}
                  >
                    {gProfile.displayName || "My Profile"}
                  </Text>

                  <Text
                    style={[
                      theme.textStyles.small,
                      { color: theme.colors.textSecondary, marginTop: 2 },
                    ]}
                    numberOfLines={1}
                  >
                    Member since{" "}
                    {(() => {
                      const joinTs = gProfile.joinDate ?? gProfile.createdAt;
                      return joinTs
                        ? joinTs.toDate().toLocaleDateString()
                        : "—";
                    })()}
                  </Text>

                  <TouchableOpacity
                    onPress={handleChangePhoto}
                    style={{ marginTop: 4 }}
                  >
                    <Text
                      style={[
                        theme.textStyles.small,
                        {
                          color: theme.colors.accent,
                          textDecorationLine: "underline",
                        },
                      ]}
                    >
                      Change photo
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Stats Card */}
              <View
                style={{
                  padding: 16,
                  borderRadius: theme.radius.lg,
                  backgroundColor: theme.colors.white,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: withAlpha(theme.colors.muted, 0.25),
                  marginBottom: theme.spacing(2),
                }}
              >
                <Text
                  style={[
                    theme.textStyles.h3,
                    { fontWeight: "700", color: theme.colors.textPrimary },
                  ]}
                >
                  Level {gProfile.level ?? 1}
                </Text>

                <View style={{ marginTop: 10 }}>
                  <Text
                    style={[
                      theme.textStyles.small,
                      { color: theme.colors.textSecondary, marginBottom: 6 },
                    ]}
                  >
                    XP: {gProfile.xp ?? 0}
                  </Text>
                  <ProgressBar value={xpToProgress(gProfile.xp ?? 0)} />
                </View>

                <View
                  style={{
                    marginTop: 14,
                    flexDirection: "row",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <StatPill label="Streak" value={`${gProfile.streakCount ?? 0}d`} />
                  <StatPill
                    label="Badges"
                    value={`${(gProfile.badges ?? []).length}`}
                  />
                </View>
              </View>

              {/* Badges */}
              <View
                style={{
                  padding: 16,
                  borderRadius: theme.radius.lg,
                  backgroundColor: theme.colors.white,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: withAlpha(theme.colors.muted, 0.25),
                  marginBottom: theme.spacing(2),
                }}
              >
                <Text
                  style={[
                    theme.textStyles.h3,
                    {
                      fontWeight: "700",
                      color: theme.colors.textPrimary,
                      marginBottom: 10,
                    },
                  ]}
                >
                  Badges
                </Text>
                <BadgesGrid badges={gProfile.badges ?? []} />
              </View>

              {/* Counters (optional quick readout) */}
              {!!gProfile.counters && (
                <View
                  style={{
                    padding: 16,
                    borderRadius: theme.radius.lg,
                    backgroundColor: theme.colors.white,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(theme.colors.muted, 0.25),
                    marginBottom: theme.spacing(2),
                  }}
                >
                  <Text
                    style={[
                      theme.textStyles.h3,
                      {
                        fontWeight: "700",
                        color: theme.colors.textPrimary,
                        marginBottom: 6,
                      },
                    ]}
                  >
                    Activity
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {Object.entries(gProfile.counters).map(([k, v]) => (
                      <StatPill key={k} label={labelize(k)} value={String(v ?? 0)} />
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/* ---------- Small components & helpers ---------- */

function StatPill({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 12,
        height: 34,
        borderRadius: 17,
        backgroundColor: withAlpha(theme.colors.primary, 0.08),
        alignItems: "center",
        justifyContent: "center",
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: withAlpha(theme.colors.primary, 0.25),
      }}
    >
      <Text style={[theme.textStyles.small, { color: theme.colors.textPrimary }]}>
        {label}: <Text style={{ fontWeight: "700" }}>{value}</Text>
      </Text>
    </View>
  );
}

function ProgressBar({ value }: { value: number }) {
  const theme = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      style={{
        height: 10,
        borderRadius: 6,
        backgroundColor: withAlpha(theme.colors.muted, 0.15),
        overflow: "hidden",
      }}
      accessibilityRole="progressbar"
      accessibilityValue={{ now: Math.round(pct * 100), min: 0, max: 100 }}
    >
      <View
        style={{
          width: `${pct * 100}%`,
          height: "100%",
          backgroundColor: theme.colors.primary,
        }}
      />
    </View>
  );
}

function BadgesGrid({ badges }: { badges: string[] }) {
  const theme = useTheme();
  if (!badges.length) {
    return (
      <Text style={[theme.textStyles.small, { color: theme.colors.textSecondary }]}>
        No badges yet — keep using the app to earn some!
      </Text>
    );
  }
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {badges.map((b) => (
        <View
          key={b}
          style={{
            paddingHorizontal: 12,
            height: 34,
            borderRadius: 17,
            backgroundColor: theme.colors.white,
            borderWidth: 1,
            borderColor: withAlpha(theme.colors.primary, 0.35),
            alignItems: "center",
            justifyContent: "center",
          }}
          accessibilityLabel={`Badge ${b}`}
        >
          <Text style={{ fontWeight: "700", color: theme.colors.primary }}>{b}</Text>
        </View>
      ))}
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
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
          alignItems: "center",
          justifyContent: "center",
        },
        disabled && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Turn absolute XP into 0..1 progress for current level band (200 XP per level). */
function xpToProgress(xp: number) {
  const band = 200;
  const intoBand = xp % band;
  return intoBand / band;
}

function labelize(key: string) {
  return key.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}
