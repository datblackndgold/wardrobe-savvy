import React, { useEffect, useRef, useState } from "react";
import { Alert, Image, View } from "react-native";
import { Picker } from "@react-native-picker/picker";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { collection, doc, getDocs } from "firebase/firestore";
import { useNavigation } from "@react-navigation/native";
import { auth, db } from "../firebase.ts";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { StudioPage, Card, Heading, Muted, Field, Action, Notice, useStudioAction } from "../features/studio/ui.tsx";
import { saveImportedPhoto } from "../features/studio/store.ts";
import { categoryMap } from "../utils/categoryMap.ts";
import { normalizeCategory } from "../utils/clothingCategories.ts";
import { analyzeImage } from "../utils/analyzeImage.ts";
import { FREE_LIMITS } from "../utils/proLimits.ts";

type Draft = { id: string; uri: string; width: number; height: number; category: string; color: string; status: "ready" | "analyzing" | "saving" | "saved" | "error"; error?: string };
const categories = [...new Set(Object.values(categoryMap))].sort();
export default function BulkImportScreen() {
  const data = useStudio();
  const navigation = useNavigation<any>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const stop = useRef(false);
  const mounted = useRef(true);
  const { busy, error, run } = useStudioAction();
  useEffect(() => { mounted.current = true; stop.current = false; return () => { mounted.current = false; stop.current = true; }; }, []);
  const patch = (id: string, fields: Partial<Draft>) => {
    if (mounted.current) setDrafts((previous) => previous.map((draft) => draft.id === id ? { ...draft, ...fields } : draft));
  };
  async function pickPhotos() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) throw new Error("Allow photo access to choose your clothing photos.");
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error("Sign in before importing clothing.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 12 - drafts.length, quality: 0.85 });
    if (result.canceled) return;
    const next = result.assets.map((asset) => ({ id: doc(collection(db, "users", uid, "wardrobeItems")).id,
      uri: asset.uri, width: asset.width, height: asset.height, category: "", color: "", status: "ready" as const }));
    if (mounted.current) setDrafts((previous) => [...previous, ...next].slice(0, 12));
  }
  async function suggestLabels(draft: Draft) {
    patch(draft.id, { status: "analyzing", error: undefined });
    try {
      const result = await analyzeImage(draft.uri);
      const category = normalizeCategory(result.category);
      patch(draft.id, { category: categories.includes(category) ? category : draft.category,
        color: result.color === "unknown" ? draft.color : result.color, status: "ready" });
    } catch (cause: any) { patch(draft.id, { status: "error", error: cause?.message || "Tag suggestion failed. You can enter tags yourself." }); }
  }
  async function importPhotos() {
    stop.current = false;
    const remaining = drafts.filter((draft) => draft.status !== "saved");
    if (remaining.some((draft) => !draft.category || !draft.color.trim())) throw new Error("Choose a category and color for each photo before importing.");
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error("Sign in before importing clothing.");
    const existing = await getDocs(collection(db, "users", uid, "wardrobeItems"));
    const existingIds = new Set(existing.docs.map((document) => document.id));
    const incoming = remaining.filter((draft) => !existingIds.has(draft.id)).length;
    let pro = false;
    try { const purchases = await import("../utils/purchases.ts"); const info = await purchases.getCustomerInfo(); pro = purchases.hasActiveEntitlement(info, purchases.ENTITLEMENT_ID); } catch { /* Use free limits if access cannot be verified. */ }
    if (!pro && existing.size + incoming > FREE_LIMITS.wardrobeItems) {
      Alert.alert("Wardrobe limit", `This batch would exceed the free limit of ${FREE_LIMITS.wardrobeItems} pieces. Import fewer photos or check your plan.`, [
        { text: "Keep editing", style: "cancel" }, { text: "View plans", onPress: () => navigation.navigate("Subscription") },
      ]); return;
    }
    let failures = 0;
    for (const draft of remaining) {
      if (stop.current) break;
      patch(draft.id, { status: "saving", error: undefined });
      try {
        const actions = draft.width > 1280 ? [{ resize: { width: 1280 } }] : draft.height > 1600 ? [{ resize: { height: 1600 } }] : [];
        const image = await ImageManipulator.manipulateAsync(draft.uri, actions, { format: ImageManipulator.SaveFormat.JPEG, compress: 0.85 });
        await saveImportedPhoto(draft.id, image.uri, draft.category, draft.color);
        patch(draft.id, { status: "saved" });
      } catch (cause: any) { failures++; patch(draft.id, { status: "error", error: cause?.message || "Import failed. Retry this photo." }); }
    }
    if (failures) throw new Error(`${failures} photo(s) need another try. Successfully saved pieces stay in your wardrobe.`);
  }
  const saved = drafts.filter((draft) => draft.status === "saved").length;
  return <StudioPage title="Add multiple pieces" subtitle="Choose up to 12 photos, review their tags, and import them together.">
    <Notice text="Choose one piece per photo. Tag suggestions use your app's existing image analysis; you can enter or correct every label yourself." />
    <Action title="Choose clothing photos" disabled={busy || drafts.length >= 12} onPress={() => void run(pickPhotos)} />
    <Notice text={error} danger />
    {!!drafts.length && <Heading>{saved} / {drafts.length} pieces saved</Heading>}
    {drafts.map((draft) => <Card key={draft.id}>
      <View style={{ alignItems: "center" }}><Image source={{ uri: draft.uri }} resizeMode="contain" style={{ width: 180, height: 180 }} /></View>
      <Muted>{draft.status === "saved" ? "Saved to your wardrobe" : draft.status === "saving" ? "Importing this photo…" : draft.status === "analyzing" ? "Suggesting labels…" : "Review this piece"}</Muted>
      {draft.status !== "saved" && <>
        <Picker accessibilityLabel="Clothing category" selectedValue={draft.category} enabled={!busy} onValueChange={(value) => patch(draft.id, { category: value })}>
          <Picker.Item label="Choose a category" value="" />{categories.map((category) => <Picker.Item key={category} label={category} value={category} />)}
        </Picker>
        <Field editable={!busy} label="Clothing color" value={draft.color} onChangeText={(color) => patch(draft.id, { color })} maxLength={80} />
        <Action title="Suggest tags for this photo" secondary disabled={busy || data.offline} onPress={() => void run(() => suggestLabels(draft))} />
        <Action title="Remove photo from batch" secondary disabled={busy} onPress={() => setDrafts((previous) => previous.filter((item) => item.id !== draft.id))} />
      </>}
      <Notice text={draft.error} danger />
    </Card>)}
    {!!drafts.length && saved < drafts.length && <Action title={busy ? "Working…" : `Import ${drafts.length - saved} remaining pieces`} disabled={busy || data.offline} onPress={() => void run(importPhotos)} />}
    {busy && <Action title="Stop after the current photo" secondary onPress={() => { stop.current = true; }} />}
    {!!saved && <Action title="View wardrobe" secondary onPress={() => navigation.navigate("Wardrobe")} />}
    {saved === drafts.length && saved > 0 && <Action title="Start another batch" secondary onPress={() => setDrafts([])} />}
  </StudioPage>;
}
