// src/screens/SettingsScreen.tsx
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View, TextInput, DevSettings } from "react-native";
import { Picker } from "@react-native-picker/picker";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Updates from "expo-updates";

// ✅ Singletons
import { auth, db, storage } from "../firebase.ts";

// UI
import SettingRow from "../components/SettingRow";
import { useSnackbar } from "../components/SnackbarProvider";

// Firestore + Storage APIs
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { ref as storageRef, deleteObject } from "firebase/storage";

// ✅ Remember Me (local-only)
import { getRememberMe, setRememberMe } from "../utils/rememberMe.ts";

// ✅ Push helpers
import {
  getPermissionStatus,
  registerAndStorePushToken,
  scheduleDailyOutfitNotification,
  cancelDailyOutfitNotification,
} from "../utils/push.ts";

// ✅ Onboarding storage keys
import {
  ONBOARDING_ALL_KEYS,
  ONBOARDING_TUTORIAL_COMPLETED_KEY,
} from "../utils/onboardingStorageKeys.ts";

// Types
export type UserSettings = {
  appearance?: "system" | "light" | "dark";
  pushOptIn?: boolean; // legacy/global opt-in (preserved)
  emailOptIn?: boolean;
  notifyDailyOutfit?: boolean; // new
  notifyLaundry?: boolean; // new
  quietHours?: { start: string; end: string }; // new
};

function isValidHHmm(v: string) {
  return /^\d{2}:\d{2}$/.test(v) && Number(v.slice(0, 2)) < 24 && Number(v.slice(3)) < 60;
}

export default function SettingsScreen() {
  const { show } = useSnackbar();
  const uid = auth.currentUser?.uid ?? null;

  const [loading, setLoading] = useState(true);

  // ---- Cloud-backed settings ----
  const [appearance, setAppearance] = useState<UserSettings["appearance"]>("system");
  const [pushOptIn, setPushOptIn] = useState<boolean>(false); // legacy/global
  const [emailOptIn, setEmailOptIn] = useState<boolean>(false);

  // ---- New Push settings ----
  const [notifyDailyOutfit, setNotifyDailyOutfit] = useState<boolean>(false);
  const [notifyLaundry, setNotifyLaundry] = useState<boolean>(false);
  const [quietStart, setQuietStart] = useState<string>("22:00");
  const [quietEnd, setQuietEnd] = useState<string>("06:00");
  const [permStatus, setPermStatus] = useState<"granted" | "denied" | "undetermined">("undetermined");

  // ---- Local-only setting (Remember Me) ----
  const [rememberMe, setRememberMeState] = useState<boolean>(true);
  const [rememberLoading, setRememberLoading] = useState<boolean>(true);

  const userDocRef = useMemo(() => (uid ? doc(db, "users", uid) : null), [uid]);

  // 🔄 Live-sync settings from Firestore (reflects changes instantly)
  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }
    const ref = doc(db, "users", uid);
    let first = true;
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          if (first) setLoading(false);
          first = false;
          return;
        }
        const data = snap.data() as UserSettings & Record<string, unknown>;
        setAppearance((data.appearance as any) || "system");
        setPushOptIn(Boolean(data.pushOptIn));
        setEmailOptIn(Boolean(data.emailOptIn));
        setNotifyDailyOutfit(Boolean(data.notifyDailyOutfit));
        setNotifyLaundry(Boolean(data.notifyLaundry));
        const qs = (data.quietHours as any)?.start ?? "22:00";
        const qe = (data.quietHours as any)?.end ?? "06:00";
        setQuietStart(isValidHHmm(qs) ? qs : "22:00");
        setQuietEnd(isValidHHmm(qe) ? qe : "06:00");
        if (first) setLoading(false);
        first = false;
      },
      () => {
        if (first) setLoading(false);
      }
    );
    return () => unsub();
  }, [uid]);

  // Load local Remember Me preference
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const pref = await getRememberMe();
        if (mounted) setRememberMeState(pref);
      } catch {
        if (mounted) setRememberMeState(true);
      } finally {
        if (mounted) setRememberLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Load current push permission status (for in-app banner)
  useEffect(() => {
    (async () => {
      try {
        const s = await getPermissionStatus();
        setPermStatus(s);
      } catch {}
    })();
  }, []);

  // Refresh permission banner when this screen gains focus
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const s = await getPermissionStatus();
        if (alive) setPermStatus(s);
      })();
      return () => {
        alive = false;
      };
    }, [])
  );

  const savePatch = useCallback(
    async (patch: Partial<UserSettings>) => {
      if (!userDocRef) return;
      try {
        await setDoc(userDocRef, patch, { merge: true });
      } catch (e) {
        console.warn("Failed to save settings patch", e);
        show("Could not save setting. Check your connection.");
      }
    },
    [userDocRef, show]
  );

  // ---- Legacy/global push + email toggles (preserved) ----
  const onTogglePush = useCallback(
    async (next: boolean) => {
      setPushOptIn(next);
      await savePatch({ pushOptIn: next });
      show(next ? "Push notifications enabled" : "Push notifications disabled");
    },
    [savePatch, show]
  );

  const onToggleEmail = useCallback(
    async (next: boolean) => {
      setEmailOptIn(next);
      await savePatch({ emailOptIn: next });
      show(next ? "Email updates enabled" : "Email updates disabled");
    },
    [savePatch, show]
  );

  const onChangeAppearance = useCallback(
    async (value: "system" | "light" | "dark") => {
      setAppearance(value);
      await savePatch({ appearance: value });
      show(`Appearance set to ${value}`);
    },
    [savePatch, show]
  );

  // ✅ Local-only Remember Me toggle
  const onToggleRemember = useCallback(
    async (next: boolean) => {
      setRememberMeState(next);
      try {
        await setRememberMe(next);
        show(next ? "You'll stay signed in on this device" : "You'll be signed out when the app closes");
      } catch {
        show("Couldn't update preference locally. Please try again.");
      }
    },
    [show]
  );

  /**
   * ✅ Daily outfit reminder toggle
   * - Persist the user's intent even if OS permission is denied (so it auto-enables later).
   * - If permission is granted and we got a token, schedule immediately.
   */
  const onToggleDailyOutfit = useCallback(
    async (next: boolean) => {
      setNotifyDailyOutfit(next);
      if (!uid) return;

      await savePatch({ notifyDailyOutfit: next });

      if (!next) {
        await cancelDailyOutfitNotification();
        show("Daily outfit reminder turned off");
        return;
      }

      // Try to register now (may be null if OS permission is denied)
      const token = await registerAndStorePushToken();
      if (!token) {
        show("Notifications are off in system settings. Once enabled, we’ll turn this on automatically.");
        // IMPORTANT: Do NOT revert the toggle; keep intent saved.
        const s = await getPermissionStatus();
        setPermStatus(s);
        return;
      }

      await scheduleDailyOutfitNotification(8, 0);
      show("Daily 8am outfit reminder scheduled");
      const s = await getPermissionStatus();
      setPermStatus(s);
    },
    [savePatch, show, uid]
  );

  // ✅ Laundry reminder toggle (persist only; scheduling to be added later)
  const onToggleLaundry = useCallback(
    async (next: boolean) => {
      setNotifyLaundry(next);
      await savePatch({ notifyLaundry: next });
      show(next ? "Laundry reminders enabled" : "Laundry reminders disabled");
    },
    [savePatch, show]
  );

  // ✅ Quiet hours edits (validate HH:mm and persist)
  const onChangeQuietStart = useCallback(
    async (v: string) => {
      setQuietStart(v);
      if (!isValidHHmm(v)) return;
      await savePatch({ quietHours: { start: v, end: quietEnd } });
      show(`Quiet hours start set to ${v}`);
    },
    [quietEnd, savePatch, show]
  );

  const onChangeQuietEnd = useCallback(
    async (v: string) => {
      setQuietEnd(v);
      if (!isValidHHmm(v)) return;
      await savePatch({ quietHours: { start: quietStart, end: v } });
      show(`Quiet hours end set to ${v}`);
    },
    [quietStart, savePatch, show]
  );

  // Export data (profile, favorites, savedOutfits, wardrobe items)
  const handleExport = useCallback(async () => {
    show("Preparing your data export…");
    try {
      if (!uid) {
        show("You must be logged in to export.");
        return;
      }

      const profileSnap = await getDoc(doc(db, "users", uid));
      const profile = profileSnap.exists() ? profileSnap.data() : {};

      const favsSnap = await getDocs(collection(db, "users", uid, "favorites"));
      const favorites = favsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      const savedSnap = await getDocs(collection(db, "users", uid, "savedOutfits"));
      const savedOutfits = savedSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      const wardrobeByUid = await getDocs(
        query(collection(db, "wardrobe"), where("uid", "==", uid), limit(500))
      );
      const wardrobeByUserId = await getDocs(
        query(collection(db, "wardrobe"), where("userId", "==", uid), limit(500))
      );
      const wardrobeItems = [
        ...wardrobeByUid.docs.map((d) => ({ id: d.id, ...d.data() })),
        ...wardrobeByUserId.docs.map((d) => ({ id: d.id, ...d.data() })),
      ];

      // For now, just preview in console; you can add a Share/Filesystem export later
      console.log("Export payload preview:", {
        profile,
        favoritesCount: favorites.length,
        savedOutfitsCount: savedOutfits.length,
        wardrobeItemsCount: wardrobeItems.length,
        favorites,
        savedOutfits,
        wardrobeItems,
      });
      show("Export ready (check console) — add Sharing to save/send the JSON.");
    } catch (e) {
      console.warn("Export failed", e);
      show("Export failed. Please try again.");
    }
  }, [uid, show]);

  // Delete account cascade
  const handleDeleteAccount = useCallback(() => {
    if (!uid) {
      show("Not signed in.");
      return;
    }
    Alert.alert(
      "Delete Account",
      "This will permanently remove your profile, favorites, saved outfits, wardrobe items, and media. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              show("Deleting your data…");
              await cascadeDeleteUser(uid);
              if (auth.currentUser) {
                await auth.currentUser.delete();
              }
              show("Account deleted.");
              // TODO: navigate to your auth/welcome screen
            } catch (e: any) {
              console.warn("Delete failed", e);
              if (e?.code === "auth/requires-recent-login") {
                Alert.alert(
                  "Re-authentication required",
                  "Please log in again and retry deleting your account.",
                  [{ text: "OK" }]
                );
              } else {
                Alert.alert("Delete failed", "Something went wrong. Please try again.");
              }
            }
          },
        },
      ]
    );
  }, [uid, show]);

  // ---- Onboarding actions (single set; the dark developer card is removed) ----
  const reloadApp = useCallback(async () => {
    try {
      await Updates.reloadAsync();
    } catch {
      try {
        DevSettings.reload();
      } catch {}
    }
  }, []);

  const rerunOnboarding = useCallback(async () => {
    try {
      // Clear any local onboarding keys AND the simple flag some screens use
      await AsyncStorage.multiRemove([...ONBOARDING_ALL_KEYS, "onboardingDone"]);
      // Also flip Firestore flag so Firestore-gated flows show onboarding again
      if (uid) {
        await setDoc(
          doc(db, "users", uid),
          { hasSeenOnboardingV2: false },
          { merge: true }
        );
      }
      show("Onboarding reset. Reloading to start questionnaire…");
    } catch {}
    await reloadApp();
  }, [reloadApp, show, uid]);

  const rerunTutorialOnly = useCallback(async () => {
    try {
      await AsyncStorage.removeItem(ONBOARDING_TUTORIAL_COMPLETED_KEY);
      show("Tutorial will show next. Reloading…");
    } catch {}
    await reloadApp();
  }, [reloadApp, show]);

  if (!uid) {
    return (
      <View style={styles.center}>
        <Text style={styles.centerText}>Please sign in to view Settings.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 48 }}>
      {/* ---------- Preferences ---------- */}
      <Text style={styles.sectionTitle}>Preferences</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Appearance</Text>
        <Text style={styles.cardSubtitle}>Choose your app theme override</Text>
        <View style={styles.pickerWrap}>
          <Picker
            selectedValue={appearance}
            onValueChange={(v) => onChangeAppearance(v as any)}
            enabled={!loading}
            testID="setting-appearance"
          >
            <Picker.Item label="System" value="system" />
            <Picker.Item label="Light" value="light" />
            <Picker.Item label="Dark" value="dark" />
          </Picker>
        </View>
      </View>

      {/* ---------- Sign-in & Security ---------- */}
      <Text style={styles.sectionTitle}>Sign-in & Security</Text>
      <View style={styles.card}>
        <SettingRow
          label="Keep me signed in"
          description={
            rememberMe
              ? "We'll restore your session next time you open the app."
              : "We'll sign you out when the app closes."
          }
          value={rememberMe}
          onValueChange={onToggleRemember}
          disabled={rememberLoading}
          testID="setting-remember-me"
        />
      </View>

      {/* ---------- Onboarding & Tutorial ---------- */}
      <Text style={styles.sectionTitle}>Onboarding & Tutorial</Text>
      <View style={styles.card}>
        <SettingRow
          label="Re-run onboarding questionnaire"
          description="Reset answers and personalize again"
          rightAccessory={<Text style={styles.link}>Reset</Text>}
          onPress={rerunOnboarding}
          testID="setting-rerun-onboarding"
        />
        <SettingRow
          label="Re-run tutorial"
          description="See the walkthrough again"
          rightAccessory={<Text style={styles.link}>Start</Text>}
          onPress={rerunTutorialOnly}
          testID="setting-rerun-tutorial"
        />
      </View>

      {/* ---------- Notifications & Email ---------- */}
      <Text style={styles.sectionTitle}>Notifications & Email</Text>
      <View style={styles.card}>
        {permStatus === "denied" && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              Notifications are turned off for Wardrobe Savvy. Enable them in your device settings to get reminders.
            </Text>
          </View>
        )}

        <SettingRow
          label="Push notifications"
          description="Global opt-in for app notifications"
          value={pushOptIn}
          onValueChange={onTogglePush}
          disabled={loading}
          testID="setting-push"
        />
        <SettingRow
          label="Email updates"
          description="Occasional product tips and updates"
          value={emailOptIn}
          onValueChange={onToggleEmail}
          disabled={loading}
          testID="setting-email"
        />

        <View style={styles.divider} />
        <Text style={styles.cardTitle}>Reminders</Text>
        <Text style={styles.cardSubtitle}>Daily outfit and laundry reminders</Text>

        <SettingRow
          label="Daily 8am outfit reminder"
          description="Get a smart outfit pick every morning"
          value={notifyDailyOutfit}
          onValueChange={onToggleDailyOutfit}
          disabled={loading}
          testID="setting-daily-outfit"
        />

        <SettingRow
          label="Laundry reminders"
          description="Get gentle nudges to keep your wardrobe ready"
          value={notifyLaundry}
          onValueChange={onToggleLaundry}
          disabled={loading}
          testID="setting-laundry"
        />

        <View style={[styles.divider, { marginTop: 12 }]} />
        <Text style={styles.cardTitle}>Quiet Hours</Text>
        <Text style={styles.cardSubtitle}>We’ll avoid sending non-urgent pushes during these times (local time)</Text>

        <View style={styles.row}>
          <Text style={styles.smallLabel}>Start (HH:mm)</Text>
          <TextInput
            style={styles.input}
            value={quietStart}
            onChangeText={onChangeQuietStart}
            placeholder="22:00"
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
          />
        </View>
        <View style={styles.row}>
          <Text style={styles.smallLabel}>End (HH:mm)</Text>
          <TextInput
            style={styles.input}
            value={quietEnd}
            onChangeText={onChangeQuietEnd}
            placeholder="06:00"
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
          />
        </View>
      </View>

      {/* ---------- Your Data ---------- */}
      <Text style={styles.sectionTitle}>Your Data</Text>
      <View style={styles.card}>
        <SettingRow
          label="Export my data (JSON)"
          description="Download profile, favorites, saved outfits, and wardrobe items"
          rightAccessory={<Text style={styles.link}>Export</Text>}
          onPress={handleExport}
          testID="setting-export"
        />
        <SettingRow
          label="Delete my account"
          description="Permanently remove all data and account access"
          rightAccessory={<Text style={[styles.link, { color: "#b00020" }]}>Delete</Text>}
          onPress={handleDeleteAccount}
          testID="setting-delete-account"
        />
      </View>
    </ScrollView>
  );
}

// ---- Helper: cascade delete user data ----
async function cascadeDeleteUser(uid: string) {
  const favs = await getDocs(collection(db, "users", uid, "favorites"));
  for (const d of favs.docs) {
    await deleteDoc(doc(db, "users", uid, "favorites", d.id));
  }

  const outfits = await getDocs(collection(db, "users", uid, "savedOutfits"));
  for (const d of outfits.docs) {
    await deleteDoc(doc(db, "users", uid, "savedOutfits", d.id));
  }

  const wardrobeByUid = await getDocs(query(collection(db, "wardrobe"), where("uid", "==", uid)));
  const wardrobeByUserId = await getDocs(query(collection(db, "wardrobe"), where("userId", "==", uid)));

  const deleteImageIfPossible = async (imageUrl?: string) => {
    if (!imageUrl) return;
    try {
      const ref = storageRef(storage, imageUrl);
      await deleteObject(ref);
    } catch {}
  };

  const delWardrobe = async (snap: Awaited<ReturnType<typeof getDocs>>) => {
    for (const d of snap.docs) {
      const data = d.data() as any;
      await deleteImageIfPossible(data?.imageUrl || data?.photoUrl || data?.imagePath);
      await deleteDoc(doc(db, "wardrobe", d.id));
    }
  };

  await delWardrobe(wardrobeByUid);
  await delWardrobe(wardrobeByUserId);

  await deleteDoc(doc(db, "users", uid));
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fafafa" },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#7a7a7a",
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 16,
    textTransform: "uppercase",
  },
  card: {
    backgroundColor: "#fff",
    marginHorizontal: 12,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#e7e7e7",
    paddingBottom: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111",
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  cardSubtitle: {
    fontSize: 13,
    color: "#666",
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  pickerWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#eee",
  },
  link: { fontSize: 15, fontWeight: "700", color: "#1e88e5" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  centerText: { color: "#666", fontSize: 16 },

  banner: { backgroundColor: "#442222", padding: 10, borderRadius: 8, marginHorizontal: 12, marginTop: 12 },
  bannerText: { color: "#ffdddd", fontSize: 13 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#eee",
    marginHorizontal: 12,
    marginTop: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 8,
    paddingHorizontal: 16,
  },
  smallLabel: { color: "#444", fontSize: 14, width: 150 },
  input: {
    backgroundColor: "#f3f3f3",
    color: "#111",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    minWidth: 110,
    textAlign: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#ddd",
  },
});
