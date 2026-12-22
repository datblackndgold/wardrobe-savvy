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
  KeyboardAvoidingView,
  Platform,
  TextInput, // 👈 added
  Keyboard,   // 👈 added
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Picker } from "@react-native-picker/picker";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import NetInfo from "@react-native-community/netinfo";
import { useRoute, useNavigation } from "@react-navigation/native";
import { doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";
import { deleteObject, ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { auth, db, storage } from "../firebase.ts";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";
import { categoryMap } from "../utils/categoryMap.ts";
import { colors as colorList, colorSwatchHex, colorMap } from "../utils/colorMap.ts";
import { analyzeImage } from "../utils/analyzeImage.ts";

type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
};

// Build category options from your normalized category map
const categories: string[] = Object.values(categoryMap);
const CAT_PLACEHOLDER = ""; // keep empty-string placeholder consistent with Add screen

// ---------- utils ----------
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
function normalizeHex(input: string): string | null {
  if (!input) return null;
  let v = input.trim();
  if (v[0] !== "#") v = `#${v}`;
  const short = /^#([0-9a-f]{3})$/i;
  const long = /^#([0-9a-f]{6})$/i;
  if (short.test(v)) {
    const s = v.slice(1);
    return `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`.toUpperCase();
  }
  if (long.test(v)) return v.toUpperCase();
  return null;
}
function contrastText(hex?: string) {
  const h = normalizeHex(hex || "");
  if (!h) return "#000";
  const r = parseInt(h.slice(1, 3), 16);
  const g = parseInt(h.slice(3, 5), 16);
  const b = parseInt(h.slice(5, 7), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 160 ? "#000" : "#fff";
}
// fuzzy mappers to align AI -> normalized maps
function fuzzyMap(val: string, map: Record<string, string>): string {
  if (!val) return "";
  const key = val.replace(/[\s\-]/g, "").toLowerCase();
  // @ts-ignore
  if (map[key]) return map[key];
  for (const k in map) if (key.includes(k)) return map[k];
  for (const v of Object.values(map)) if ((v as string).toLowerCase() === key) return v;
  return "";
}
function getEditDistance(a: string, b: string): number {
  if (!a || !b) return 99;
  const matrix = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      matrix[i][j] =
        a[i - 1] === b[j - 1]
          ? matrix[i - 1][j - 1]
          : 1 + Math.min(matrix[i - 1][j], matrix[i][j - 1], matrix[i - 1][j - 1]);
    }
  }
  return matrix[a.length][b.length];
}
function suggestLikely(val: string, pool: string[]): string[] {
  const v = (val || "").toLowerCase();
  if (!v) return [];
  return pool.filter(
    (c) =>
      c.toLowerCase().includes(v) ||
      v.includes(c.toLowerCase()) ||
      getEditDistance(v, c.toLowerCase()) <= 2
  );
}
function pickBest(conf: number | null, suggestions: string[]): string {
  if (!suggestions?.length) return "";
  if ((conf ?? 0) >= 0.7) return suggestions[0];
  if (suggestions.length === 1) return suggestions[0];
  return ""; // let user choose if ambiguous
}
// try to delete an image from our Firebase bucket if URL matches pattern
async function deleteImageIfOwned(imageUrl?: string) {
  if (!imageUrl) return;
  try {
    const pathEncoded = imageUrl.split("/o/")[1]?.split("?")[0];
    if (!pathEncoded) return;
    const pathDecoded = decodeURIComponent(pathEncoded);
    const imgRef = storageRef(storage, pathDecoded);
    await deleteObject(imgRef);
  } catch {
    // non-fatal
  }
}

export default function EditItemScreen() {
  const t = useTheme();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { item } = (route.params || {}) as { item: WardrobeItem };

  const [category, setCategory] = useState<string>(item?.category ?? "");
  const [color, setColor] = useState<string>(item?.color ?? "");
  const [imageUrl, setImageUrl] = useState<string>(item?.imageUrl ?? "");
  const [newImageUri, setNewImageUri] = useState<string | null>(null); // local replacement pending upload

  const [loadingItem, setLoadingItem] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [analyzing, setAnalyzing] = useState<boolean>(false);

  const [aiRawCat, setAiRawCat] = useState<string>("");
  const [aiRawCol, setAiRawCol] = useState<string>("");
  const [confidence, setConfidence] = useState<number | null>(null);

  // HEX entry state (mirrors Add screen)
  const [hexInput, setHexInput] = useState<string>("");
  const hexIsValid = useMemo(() => normalizeHex(hexInput) !== null, [hexInput]);

  // Initialize HEX preview if current color has a known swatch
  useEffect(() => {
    if (color && colorSwatchHex[color]) {
      setHexInput(colorSwatchHex[color].toUpperCase());
    }
  }, [color]);

  // Load latest from Firestore (ensure we edit freshest data)
  useEffect(() => {
    const fetchItem = async () => {
      try {
        setLoadingItem(true);
        const uid = auth.currentUser?.uid;
        if (!uid) throw new Error("User not logged in.");
        if (!item?.id) throw new Error("Missing item id.");

        const ref = doc(db, "users", uid, "wardrobeItems", item.id);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as Partial<WardrobeItem>;
          const cat = (data.category as string) || "";
          const col = (data.color as string) || "";
          const url = (data.imageUrl as string) || "";
          setCategory(cat);
          setColor(col);
          setImageUrl(url);
          if (col && colorSwatchHex[col]) setHexInput(colorSwatchHex[col].toUpperCase());
        } else {
          Alert.alert("Not found", "This item no longer exists.");
          navigation.goBack();
        }
      } catch (e: any) {
        Alert.alert("Error", e?.message || "Failed to load item.");
      } finally {
        setLoadingItem(false);
      }
    };
    fetchItem();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  const canSave = useMemo(
    () => !!category && !!color && !saving && !deleting && !loadingItem,
    [category, color, saving, deleting, loadingItem]
  );

  // -------- Photo replace + AI analyze --------
  const runAnalysis = useCallback(async (uri: string) => {
    setAnalyzing(true);
    try {
      const ai: any = await analyzeImage(uri);
      const rawCat = ai?.category || "";
      const rawCol = ai?.color || "";
      const conf = ai?.confidence ?? null;

      setAiRawCat(rawCat);
      setAiRawCol(rawCol);
      setConfidence(conf);

      let mappedCategory = fuzzyMap(rawCat, categoryMap);
      let mappedColor = fuzzyMap(rawCol, colorMap);

      if (!mappedCategory) {
        const sugCat = suggestLikely(rawCat, categories);
        const best = pickBest(conf, sugCat);
        if (best) mappedCategory = best;
      }
      if (!mappedColor) {
        const sugCol = suggestLikely(rawCol, colorList);
        const best = pickBest(conf, sugCol);
        if (best) mappedColor = best;
      }

      if (mappedCategory) setCategory(mappedCategory);
      if (mappedColor) {
        setColor(mappedColor);
        if (colorSwatchHex[mappedColor]) setHexInput(colorSwatchHex[mappedColor].toUpperCase());
      }
    } catch (e: any) {
      Alert.alert("Image analysis failed", e?.message || String(e));
    } finally {
      setAnalyzing(false);
    }
  }, []);

  const chooseFromLibrary = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission required", "Please allow access to your photos.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes:
        // @ts-ignore
        (ImagePicker as any).MediaType?.Images ?? ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.85,
    });
    if (!res.canceled) {
      // resize for consistency with Add flow
      try {
        const manip = await ImageManipulator.manipulateAsync(
          res.assets[0].uri,
          [{ resize: { width: 2048 } }],
          { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG }
        );
        setNewImageUri(manip.uri);
        await runAnalysis(manip.uri);
      } catch {
        setNewImageUri(res.assets[0].uri);
        await runAnalysis(res.assets[0].uri);
      }
    }
  }, [runAnalysis]);

  const takePhoto = useCallback(async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission required", "Please allow camera access.");
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality: 0.85,
    });
    if (!res.canceled) {
      try {
        const manip = await ImageManipulator.manipulateAsync(
          res.assets[0].uri,
          [{ resize: { width: 2048 } }],
          { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG }
        );
        setNewImageUri(manip.uri);
        await runAnalysis(manip.uri);
      } catch {
        setNewImageUri(res.assets[0].uri);
        await runAnalysis(res.assets[0].uri);
      }
    }
  }, [runAnalysis]);

  // -------- Save changes (with safe image replacement) --------
  const handleSave = useCallback(async () => {
    try {
      setSaving(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("User not logged in.");
      if (!item?.id) throw new Error("Missing item id.");

      if (!category || !color) {
        Alert.alert("Missing fields", "Please select a category and a color.");
        return;
      }

      const net = await NetInfo.fetch();
      if (!net.isConnected) {
        Alert.alert("Offline", "You’re not connected. Please try again when online.");
        return;
      }

      let updatedImageUrl = imageUrl;

      // If there's a new local image, upload first
      if (newImageUri) {
        const resp = await fetch(newImageUri);
        const blob: any = await resp.blob();
        const contentType =
          blob?.type && String(blob.type).startsWith("image/") ? blob.type : "image/jpeg";

        const path = `users/${uid}/wardrobeItems/${item.id}/edited-${Date.now()}.jpg`;
        const r = storageRef(storage, path);
        await uploadBytes(r, blob, { contentType });
        updatedImageUrl = await getDownloadURL(r);
      }

      // Update Firestore
      await setDoc(
        doc(db, "users", uid, "wardrobeItems", item.id),
        {
          category,
          color,
          imageUrl: updatedImageUrl,
          updatedAt: new Date(),
        },
        { merge: true }
      );

      // If we successfully uploaded a new image, delete the old one (best-effort)
      if (newImageUri && imageUrl && imageUrl !== updatedImageUrl) {
        await deleteImageIfOwned(imageUrl);
      }

      setImageUrl(updatedImageUrl);
      setNewImageUri(null);

      Alert.alert("Saved", "Wardrobe item updated successfully.");
      navigation.goBack();
    } catch (e: any) {
      Alert.alert("Update failed", e?.message || "Unable to save changes.");
    } finally {
      setSaving(false);
    }
  }, [category, color, imageUrl, newImageUri, item?.id, navigation]);

  // -------- Delete item --------
  const handleDelete = useCallback(async () => {
    try {
      setDeleting(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("User not logged in.");
      if (!item?.id) throw new Error("Missing item id.");

      const net = await NetInfo.fetch();
      if (!net.isConnected) {
        Alert.alert("Offline", "You’re not connected. Please try again when online.");
        return;
      }

      await deleteDoc(doc(db, "users", uid, "wardrobeItems", item.id));

      // Best-effort delete of image from Storage (if our bucket)
      if (imageUrl) {
        await deleteImageIfOwned(imageUrl);
      }

      Alert.alert("Deleted", "Item and its image have been removed.");
      navigation.goBack();
    } catch (e: any) {
      Alert.alert("Deletion failed", e?.message || "Unable to delete this item.");
    } finally {
      setDeleting(false);
    }
  }, [imageUrl, item?.id, navigation]);

  const confirmDelete = useCallback(() => {
    Alert.alert("Delete Item", "Are you sure you want to permanently delete this item?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: handleDelete },
    ]);
  }, [handleDelete]);

  const busy = loadingItem || saving || deleting;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "left", "right", "bottom"]}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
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
                Replace photo, tweak details, then save.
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
            {/* Preview + actions */}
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
              <View style={{ position: "relative" }}>
                <Image
                  source={
                    newImageUri
                      ? { uri: newImageUri }
                      : imageUrl
                        ? { uri: imageUrl }
                        // @ts-ignore provide a placeholder asset if you have one
                        : require("../../assets/placeholder.png")
                  }
                  style={{
                    width: "100%",
                    height: 260,
                    borderRadius: t.radius.md,
                    backgroundColor: withAlpha("#000", 0.05),
                  }}
                />
                {(analyzing || saving) && (
                  <ActivityIndicator
                    size="small"
                    color={t.colors.textSecondary}
                    style={{ position: "absolute", top: "48%", left: "48%" }}
                  />
                )}
              </View>

              <View style={{ flexDirection: "row", gap: 8, marginTop: t.spacing(1) }}>
                <SecondaryButton title="📁 Replace" onPress={chooseFromLibrary} />
                <SecondaryButton title="📷 Camera" onPress={takePhoto} />
                <SecondaryButton
                  title="✨ Re-analyze"
                  onPress={() => {
                    const uri = newImageUri || imageUrl;
                    if (!uri) {
                      Alert.alert("No image", "Please add or replace the photo first.");
                      return;
                    }
                    // If using a remote URL, we can't guarantee edit/crop; still okay to analyze the URL
                    runAnalysis(uri);
                  }}
                />
              </View>

              {(aiRawCat || aiRawCol) && (
                <Text
                  style={[
                    t.textStyles.small,
                    { color: t.colors.textSecondary, marginTop: t.spacing(1) },
                  ]}
                >
                  AI: {aiRawCat ? `category "${aiRawCat}"` : ""} {aiRawCol ? `• color "${aiRawCol}"` : ""}{" "}
                  {confidence !== null ? `• ${(confidence * 100).toFixed(0)}%` : ""}
                </Text>
              )}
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
                selectedValue={category || CAT_PLACEHOLDER}
                onValueChange={(val) => setCategory(val)}
                enabled={!busy}
                mode="dropdown"
                dropdownIconColor={t.colors.textPrimary}
                style={{
                  color: t.colors.textPrimary,
                  backgroundColor: t.colors.white,
                  height: 48,
                }}
                itemStyle={{
                  color: t.colors.textPrimary,
                }}
              >
                <Picker.Item
                  label="Select Category"
                  value={CAT_PLACEHOLDER}
                  color={withAlpha(t.colors.textSecondary, 0.75)}
                />
                {categories.map((cat) => (
                  <Picker.Item key={cat} label={cat} value={cat} color={t.colors.textPrimary} />
                ))}
              </Picker>
            </View>

            {/* Color swatches quick pick */}
            <Text
              style={[
                t.textStyles.h3,
                { color: t.colors.textPrimary, fontWeight: "600", marginTop: t.spacing(1), marginBottom: 6 },
              ]}
            >
              Color
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: t.spacing(1) }}>
              {colorList.map((col) => {
                const selected = color === col;
                const bg = colorSwatchHex[col];
                return (
                  <TouchableOpacity
                    key={col}
                    onPress={() => {
                      setColor(col);
                      if (bg) setHexInput(bg.toUpperCase());
                    }}
                    activeOpacity={0.85}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 16,
                      marginRight: 8,
                      marginBottom: 8,
                      backgroundColor: bg || t.colors.cardBackground,
                      borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                      borderColor: selected ? t.colors.accent : withAlpha(t.colors.muted, 0.25),
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Set color ${col}`}
                  >
                    <Text style={{ color: contrastText(bg), fontWeight: "700" }}>
                      {selected ? "✓ " : ""}
                      {col}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Manual HEX entry (mirrors Add screen) */}
            <View
              style={{
                marginTop: t.spacing(1),
                backgroundColor: t.colors.cardBackground,
                borderRadius: t.radius.md,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: withAlpha(t.colors.muted, 0.25),
                padding: t.spacing(1.5),
              }}
            >
              <Text style={[t.textStyles.body, { color: t.colors.textPrimary, marginBottom: 6 }]}>
                Or enter a HEX color
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 6,
                    backgroundColor: hexIsValid ? (normalizeHex(hexInput) as string) : withAlpha("#000", 0.06),
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(t.colors.muted, 0.3),
                    marginRight: 8,
                  }}
                />
                <TextInput
                  value={hexInput}
                  onChangeText={setHexInput}
                  placeholder="#RRGGBB"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={7}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  style={{
                    flex: 1,
                    height: 44,
                    borderRadius: 8,
                    paddingHorizontal: 12,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: withAlpha(t.colors.muted, 0.3),
                    backgroundColor: t.colors.white,
                    color: t.colors.textPrimary,
                  }}
                />
                <PrimaryButton
                  title="Use HEX"
                  onPress={() => {
                    const norm = normalizeHex(hexInput);
                    if (!norm) {
                      Alert.alert("Invalid HEX", "Enter a color like #112233 or #ABC.");
                      return;
                    }
                    setColor("Custom");
                    setHexInput(norm);
                  }}
                  style={{ marginLeft: 8, height: 44, paddingHorizontal: 12, borderRadius: 10 }}
                />
              </View>
              {!hexIsValid && hexInput.length > 0 && (
                <Text style={[t.textStyles.small, { color: t.colors.danger, marginTop: 6 }]}>
                  Invalid HEX — try formats like #1A2B3C or #ABC
                </Text>
              )}
            </View>

            {/* Save / Delete */}
            {busy ? (
              <ActivityIndicator size="large" color={t.colors.primary} style={{ marginTop: 20 }} />
            ) : (
              <>
                <PrimaryButton
                  title={canSave ? "Save Changes" : "Select category & color"}
                  onPress={handleSave}
                  disabled={!canSave}
                  style={{ marginVertical: 6, opacity: canSave ? 1 : 0.7 }}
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

          {/* Global busy overlay */}
          {(saving || deleting) && (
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
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Minimal extra styles
const styles = StyleSheet.create({});
