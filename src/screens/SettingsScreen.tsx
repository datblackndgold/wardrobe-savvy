// src/screens/SettingsScreen.tsx
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { Picker } from "@react-native-picker/picker";

// ✅ Singletons
import { auth, db, storage } from "../firebase";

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
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { ref as storageRef, deleteObject } from "firebase/storage";

// ✅ Remember Me (local-only)
import { getRememberMe, setRememberMe } from "../utils/rememberMe";

// Types
export type UserSettings = {
  appearance?: "system" | "light" | "dark";
  pushOptIn?: boolean;
  emailOptIn?: boolean;
};

export default function SettingsScreen() {
  const { show } = useSnackbar();
  const uid = auth.currentUser?.uid ?? null;

  const [loading, setLoading] = useState(true);

  // ---- Cloud-backed settings ----
  const [appearance, setAppearance] = useState<UserSettings["appearance"]>("system");
  const [pushOptIn, setPushOptIn] = useState<boolean>(false);
  const [emailOptIn, setEmailOptIn] = useState<boolean>(false);

  // ---- Local-only setting (Remember Me) ----
  const [rememberMe, setRememberMeState] = useState<boolean>(true);
  const [rememberLoading, setRememberLoading] = useState<boolean>(true);

  // Load cloud settings
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!uid) return;
        const userRef = doc(db, "users", uid);
        const snap = await getDoc(userRef);
        if (mounted && snap.exists()) {
          const data = snap.data() as UserSettings & Record<string, unknown>;
          setAppearance((data.appearance as any) || "system");
          setPushOptIn(Boolean(data.pushOptIn));
          setEmailOptIn(Boolean(data.emailOptIn));
        }
      } catch (e) {
        console.warn("Failed to load settings", e);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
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

  const userDocRef = useMemo(() => (uid ? doc(db, "users", uid) : null), [uid]);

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

      console.log("Export payload preview:", {
        profile,
        favoritesCount: favorites.length,
        savedOutfitsCount: savedOutfits.length,
        wardrobeItemsCount: wardrobeItems.length,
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

      {/* ---------- Notifications & Email ---------- */}
      <Text style={styles.sectionTitle}>Notifications & Email</Text>
      <View style={styles.card}>
        <SettingRow
          label="Push notifications"
          description="Get reminders and smart suggestions"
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
  // favorites
  const favs = await getDocs(collection(db, "users", uid, "favorites"));
  for (const d of favs.docs) {
    await deleteDoc(doc(db, "users", uid, "favorites", d.id));
  }

  // savedOutfits
  const outfits = await getDocs(collection(db, "users", uid, "savedOutfits"));
  for (const d of outfits.docs) {
    await deleteDoc(doc(db, "users", uid, "savedOutfits", d.id));
  }

  // wardrobe items owned by this user (two common keys)
  const wardrobeByUid = await getDocs(query(collection(db, "wardrobe"), where("uid", "==", uid)));
  const wardrobeByUserId = await getDocs(query(collection(db, "wardrobe"), where("userId", "==", uid)));

  const deleteImageIfPossible = async (imageUrl?: string) => {
    if (!imageUrl) return;
    try {
      const ref = storageRef(storage, imageUrl); // works for gs:// or https download URLs
      await deleteObject(ref);
    } catch {
      // ignore if not a Firebase Storage URL/path
    }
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

  // finally the user profile doc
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
  },
  cardTitle: { fontSize: 16, fontWeight: "700", color: "#111", paddingHorizontal: 16, paddingTop: 14 },
  cardSubtitle: { fontSize: 13, color: "#666", paddingHorizontal: 16, paddingBottom: 8 },
  pickerWrap: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#eee" },
  link: { fontSize: 15, fontWeight: "700", color: "#1e88e5" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  centerText: { fontSize: 16, color: "#333" },
});
