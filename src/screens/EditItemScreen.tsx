// src/screens/EditItemScreen.tsx
import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  TouchableOpacity,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Picker } from "@react-native-picker/picker";
import { useRoute, useNavigation } from "@react-navigation/native";
import { doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";
import { deleteObject, ref as storageRef } from "firebase/storage";
import { auth, db, storage } from "../firebase.ts";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";
import { categoryMap } from "../utils/categoryMap.ts";
import { colors as colorList } from "../utils/colorMap.ts";

type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
};

// Build category options from your normalized category map
const categories: string[] = Object.values(categoryMap);

function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function EditItemScreen() {
  const t = useTheme();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { item } = (route.params || {}) as { item: WardrobeItem };

  const [category, setCategory] = useState<string>(item?.category ?? "");
  const [color, setColor] = useState<string>(item?.color ?? "");
  const [imageUrl, setImageUrl] = useState<string>(item?.imageUrl ?? "");
  const [loading, setLoading] = useState<boolean>(false);

  // Load latest from Firestore
  useEffect(() => {
    const fetchItem = async () => {
      try {
        setLoading(true);
        const uid = auth.currentUser?.uid;
        if (!uid) throw new Error("User not logged in.");
        if (!item?.id) throw new Error("Missing item id.");

        const ref = doc(db, "users", uid, "wardrobeItems", item.id);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as Partial<WardrobeItem>;
          setCategory((data.category as string) || "");
          setColor((data.color as string) || "");
          setImageUrl((data.imageUrl as string) || "");
        }
      } catch (e: any) {
        Alert.alert("Error", e?.message || "Failed to load item.");
      } finally {
        setLoading(false);
      }
    };
    fetchItem();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  const canSave = useMemo(() => !!category && !!color && !loading, [category, color, loading]);

  const handleSave = useCallback(async () => {
    try {
      setLoading(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("User not logged in.");
      if (!item?.id) throw new Error("Missing item id.");

      if (!category || !color) {
        Alert.alert("Missing fields", "Please select a category and a color.");
        return;
      }

      await setDoc(
        doc(db, "users", uid, "wardrobeItems", item.id),
        { category, color, imageUrl },
        { merge: true }
      );

      Alert.alert("Saved", "Wardrobe item updated successfully.");
      navigation.goBack();
    } catch (e: any) {
      Alert.alert("Update failed", e?.message || "Unable to save changes.");
    } finally {
      setLoading(false);
    }
  }, [category, color, imageUrl, item?.id, navigation]);

  // --- Define handleDelete FIRST ---
  const handleDelete = useCallback(async () => {
    try {
      setLoading(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("User not logged in.");
      if (!item?.id) throw new Error("Missing item id.");

      // Delete Firestore doc
      await deleteDoc(doc(db, "users", uid, "wardrobeItems", item.id));

      // Best-effort delete of image from Storage (if our bucket)
      if (imageUrl) {
        const pathEncoded = imageUrl.split("/o/")[1]?.split("?")[0];
        if (pathEncoded) {
          const pathDecoded = decodeURIComponent(pathEncoded);
          const imgRef = storageRef(storage, pathDecoded);
          try {
            await deleteObject(imgRef);
          } catch {
            // image may already be gone / external; non-fatal
          }
        }
      }

      Alert.alert("Deleted", "Item and its image have been removed.");
      navigation.goBack();
    } catch (e: any) {
      Alert.alert("Deletion failed", e?.message || "Unable to delete this item.");
    } finally {
      setLoading(false);
    }
  }, [imageUrl, item?.id, navigation]);
  // ---------------------------------

  const confirmDelete = useCallback(() => {
    Alert.alert("Delete Item", "Are you sure you want to permanently delete this item?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: handleDelete },
    ]);
  }, [handleDelete]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right"]}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: t.colors.background }}>
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: t.spacing(2),
            paddingTop: t.spacing(1),
            paddingBottom: t.spacing(1.5),
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: withAlpha(t.colors.muted, 0.4),
            backgroundColor: t.colors.white,
          }}
        >
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            activeOpacity={0.8}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: withAlpha(t.colors.textSecondary, 0.08),
            }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityLabel="Go back"
            accessibilityRole="button"
          >
            <Ionicons name="arrow-back" size={22} color={t.colors.textPrimary} />
          </TouchableOpacity>

          <View style={{ flex: 1, marginLeft: t.spacing(1) }}>
            <Text style={[t.textStyles.h2, { color: t.colors.textPrimary, fontWeight: "700" }]}>
              Edit Wardrobe Item
            </Text>
            <Text style={[t.textStyles.small, { color: t.colors.textSecondary, marginTop: 2 }]}>
              Update category or color, then save.
            </Text>
          </View>

          <View style={{ width: 24 }} />
        </View>

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: t.spacing(2),
            paddingTop: t.spacing(2),
            paddingBottom: t.spacing(4),
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Preview */}
          <View
            style={{
              backgroundColor: t.colors.cardBackground,
              borderRadius: t.radius.lg,
              padding: t.spacing(2),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(t.colors.muted, 0.2),
              marginBottom: t.spacing(2),
            }}
          >
            <Image
              source={
                imageUrl
                  ? { uri: imageUrl }
                  // @ts-ignore provide a placeholder asset if you have one
                  : require("../../assets/placeholder.png")
              }
              style={{
                width: "100%",
                height: 240,
                borderRadius: t.radius.md,
                backgroundColor: withAlpha("#000", 0.05),
              }}
            />
          </View>

          {/* Category */}
          <Text
            style={[
              t.textStyles.h3,
              { color: t.colors.textPrimary, fontWeight: "600", marginTop: t.spacing(1), marginBottom: 6 },
            ]}
          >
            Category
          </Text>
          <View
            style={{
              backgroundColor: t.colors.cardBackground,
              borderRadius: t.radius.md,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(t.colors.muted, 0.25),
              overflow: "hidden",
              marginBottom: t.spacing(2),
            }}
          >
            <Picker
              selectedValue={category ?? ""}
              onValueChange={(val) => setCategory(val)}
              enabled={!loading}
              mode="dropdown"
              dropdownIconColor={t.colors.textPrimary}
              style={{
                color: t.colors.textPrimary,       // ensure visible text
                backgroundColor: t.colors.white,   // avoid white-on-white inheritance
                height: 48,
              }}
              itemStyle={{
                color: t.colors.textPrimary,       // iOS picker rows
              }}
            >
              <Picker.Item
                label="Select Category"
                value=""
                enabled={false}
                color={withAlpha(t.colors.textSecondary, 0.75)}
              />
              {categories.map((cat) => (
                <Picker.Item key={cat} label={cat} value={cat} color={t.colors.textPrimary} />
              ))}
            </Picker>
          </View>

          {/* Color */}
          <Text
            style={[
              t.textStyles.h3,
              { color: t.colors.textPrimary, fontWeight: "600", marginTop: t.spacing(1), marginBottom: 6 },
            ]}
          >
            Color
          </Text>
          <View
            style={{
              backgroundColor: t.colors.cardBackground,
              borderRadius: t.radius.md,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: withAlpha(t.colors.muted, 0.25),
              overflow: "hidden",
              marginBottom: t.spacing(2),
            }}
          >
            <Picker
              selectedValue={color ?? ""}
              onValueChange={(val) => setColor(val)}
              enabled={!loading}
              mode="dropdown"
              dropdownIconColor={t.colors.textPrimary}
              style={{
                color: t.colors.textPrimary,
                backgroundColor: t.colors.white,
                height: 48,
              }}
              itemStyle={{ color: t.colors.textPrimary }}
            >
              <Picker.Item
                label="Select Color"
                value=""
                enabled={false}
                color={withAlpha(t.colors.textSecondary, 0.75)}
              />
              {colorList.map((c) => (
                <Picker.Item key={c} label={c} value={c} color={t.colors.textPrimary} />
              ))}
            </Picker>
          </View>

          {/* Save / Delete */}
          {loading ? (
            <ActivityIndicator size="large" color={t.colors.primary} style={{ marginTop: 20 }} />
          ) : (
            <>
              <PrimaryButton
                title="Save Changes"
                onPress={handleSave}
                disabled={!canSave}
                style={{ marginVertical: 6 }}
              />
              <SecondaryButton
                title="Delete Item"
                onPress={confirmDelete}
                style={{
                  marginVertical: 6,
                  backgroundColor: withAlpha(t.colors.danger, 0.12),
                  borderColor: withAlpha(t.colors.danger, 0.4),
                }}
                textStyle={{ color: t.colors.danger, fontWeight: "700" }}
              />
            </>
          )}
        </ScrollView>

        {/* Busy overlay */}
        {loading && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              backgroundColor: withAlpha("#000", 0.08),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ActivityIndicator size="large" color={t.colors.primary} />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
