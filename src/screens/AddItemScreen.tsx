// src/screens/AddItemScreen.tsx
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  View,
  Text,
  Image,
  ActivityIndicator,
  Alert,
  ScrollView,
  Animated,
  StyleSheet,
  Switch,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import NetInfo from "@react-native-community/netinfo";
import app, { auth, db, storage } from "../firebase.ts";
import {
  collection,
  addDoc,
  setDoc,
  getDocs,
  Timestamp,
  serverTimestamp,
  doc,          // 👈 NEW: needed for XP write
  increment,    // 👈 NEW: needed for XP write
} from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { analyzeImage } from "../utils/analyzeImage.ts";
import { categoryMap } from "../utils/categoryMap.ts";
import { colors as colorList, colorSwatchHex, colorMap } from "../utils/colorMap.ts";
import Purchases from "react-native-purchases";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext.tsx";
import PrimaryButton from "../components/PrimaryButton.tsx";
import SecondaryButton from "../components/SecondaryButton.tsx";
import { FREE_LIMITS } from "../utils/proLimits.ts";

// ▼▼▼ Budget Tracker fields UI
import PurchaseFields, { PurchaseFieldsValue } from "../components/PurchaseFields.tsx";

// ---------- Constants ----------
const categories: string[] = Object.values(categoryMap);

// For picker media type (SDK compat)
const MEDIA_IMAGES =
  (ImagePicker as any).MediaType?.Images ?? ImagePicker.MediaTypeOptions.Images;

// ---------- Helpers ----------
function fuzzyMap(val: string, map: Record<string, string>): string {
  if (!val) return "";
  const key = val.replace(/[\s\-]/g, "").toLowerCase();
  if ((map as any)[key]) return (map as any)[key];
  for (const k in map) if (key.includes(k)) return map[k];
  for (const v of Object.values(map)) if ((v as string).toLowerCase() === key) return v as string;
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
  const valL = (val || "").toLowerCase();
  if (!valL) return [];
  return pool.filter(
    (c: string) =>
      c.toLowerCase().includes(valL) ||
      valL.includes(c.toLowerCase()) ||
      getEditDistance(valL, c.toLowerCase()) <= 2
  );
}
function ambiguousCategory(raw: string, mapped: string, conf: number | null): boolean {
  return (
    !mapped ||
    (conf !== null && conf < 0.7) ||
    ["balance", "sleeve", "clothing", "textile"].includes(raw?.toLowerCase?.())
  );
}
function ambiguousColor(raw: string, mapped: string, conf: number | null): boolean {
  return (
    !mapped ||
    (conf !== null && conf < 0.7) ||
    ["textile", "linen", "material"].includes(raw?.toLowerCase?.())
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
/** pick first suggestion if high confidence or only one option */
function pickBest(conf: number | null, suggestions: string[]): string {
  if (!suggestions?.length) return "";
  if ((conf ?? 0) >= 0.7) return suggestions[0];
  if (suggestions.length === 1) return suggestions[0];
  return "";
}
// Auto-contrast text (for color chips)
function contrastText(hex?: string) {
  const h = normalizeHex(hex || "");
  if (!h) return "#000";
  const r = parseInt(h.slice(1, 3), 16);
  const g = parseInt(h.slice(3, 5), 16);
  const b = parseInt(h.slice(5, 7), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 160 ? "#000" : "#fff";
}
function eq(a?: string, b?: string) {
  return (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
}
function logStorageError(e: any) {
  try {
    console.log("[Storage] code:", e?.code);
    console.log("[Storage] message:", e?.message);
    console.log("[Storage] name:", e?.name);
    console.log("[Storage] serverResponse:", e?.serverResponse);
    console.log("[Storage] customData:", e?.customData);
  } catch {}
}
// —— Visual helpers for grid overlay
function gridLineStyle() {
  return {
    position: "absolute" as const,
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: withAlpha("#FFFFFF", 0.65),
  };
}
function gridDotStyle() {
  return {
    position: "absolute" as const,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: withAlpha("#FFFFFF", 0.9),
  };
}

// Try to infer a safe image contentType based on URI (for Storage rule allow-list)
function inferImageContentType(uri: string, fallback = "image/jpeg"): string {
  const u = uri.toLowerCase();
  if (u.endsWith(".jpg") || u.endsWith(".jpeg")) return "image/jpeg";
  if (u.endsWith(".png")) return "image/png";
  if (u.endsWith(".webp")) return "image/webp";
  if (u.endsWith(".heic")) return "image/heic";
  if (u.endsWith(".heif")) return "image/heif";
  if (u.endsWith(".avif")) return "image/avif";
  return fallback;
}

// ---------- Header ----------
function Header({ onBack }: { onBack: () => void }) {
  const t = useTheme();
  return (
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
        onPress={onBack}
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
          Add New Wardrobe Item
        </Text>
        <Text style={[t.textStyles.small, { color: t.colors.textSecondary, marginTop: 2 }]}>
          Snap or pick a photo • Let AI prefill details
        </Text>
      </View>

      <View style={{ width: 24 }} />
    </View>
  );
}

type ExistingItem = {
  id: string;
  category?: string;
  color?: string;
  imageUrl?: string;
  imageHash?: string;
};

export default function AddItemScreen() {
  const t = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const [image, setImage] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("");
  const [color, setColor] = useState<string>("");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [aiRawColor, setAiRawColor] = useState<string>("");
  const [aiRawCategory, setAiRawCategory] = useState<string>("");
  const [aiPalette, setAiPalette] = useState<Array<{ name?: string; hex: string }>>([]);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [addSuccess, setAddSuccess] = useState<boolean>(false);
  const [wardrobeCount, setWardrobeCount] = useState<number>(0);
  const [isPro, setIsPro] = useState(false);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [hexInput, setHexInput] = useState<string>("");

  const [existingItems, setExistingItems] = useState<ExistingItem[]>([]);

  // ▼▼▼ purchase capture state
  const [purchase, setPurchase] = useState<PurchaseFieldsValue>({
    price: "",
    currency: "USD",
    store: "",
    dateISO: new Date().toISOString().slice(0, 10),
    notes: "",
  });

  // ▼▼▼ custom category sheet
  const [categorySheetVisible, setCategorySheetVisible] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const savingRef = useRef(false);
  const mountedRef = useRef(true);

  const atCap = useMemo(
    () => !isPro && wardrobeCount >= FREE_LIMITS.wardrobeItems,
    [isPro, wardrobeCount]
  );

  useEffect(() => {
    mountedRef.current = true;
    console.log("[AddItemScreen] mounted");
    console.log(
      "[AuthDebug] initial currentUser uid =",
      auth.currentUser?.uid || null,
      "isAnonymous=",
      (auth.currentUser as any)?.isAnonymous
    );
    console.log("[StorageDebug] app.options.storageBucket =", app.options.storageBucket);
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchWardrobeCountAndPro = useCallback(async () => {
    try {
      const uid = auth.currentUser?.uid;
      console.log("[AuthDebug] fetchWardrobeCountAndPro uid =", uid || null);
      if (!uid) {
        if (!mountedRef.current) return;
        setWardrobeCount(0);
        setExistingItems([]);
        setIsPro(false);
        return;
      }
      const snap = await getDocs(collection(db, "users", uid, "wardrobeItems"));
      if (!mountedRef.current) return;
      setWardrobeCount(snap.size);

      // Cache for duplicate checks
      const items: ExistingItem[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as any;
        items.push({
          id: docSnap.id,
          category: d?.category || "",
          color: d?.color || "",
          imageUrl: d?.imageUrl || "",
          imageHash: d?.imageHash || "",
        });
      });
      setExistingItems(items);

      const customerInfo = await Purchases.getCustomerInfo().catch(() => null);
      if (!mountedRef.current) return;
      setIsPro(!!customerInfo?.entitlements?.active?.["Pro"]);
    } catch (err) {
      console.log("[AddItemScreen] fetchWardrobeCountAndPro error:", err);
      if (!mountedRef.current) return;
      setIsPro(false);
    }
  }, []);

  useEffect(() => {
    fetchWardrobeCountAndPro();
  }, [fetchWardrobeCountAndPro]);

  // Handle onProUpgrade callback (from Subscription)
  useEffect(() => {
    if (route.params && typeof route.params.onProUpgrade === "function") {
      try {
        route.params.onProUpgrade();
      } catch {}
      navigation.setParams({ onProUpgrade: undefined });
    }
  }, [route.params, navigation]);

  const resetForm = useCallback(() => {
    setImage(null);
    setCategory("");
    setColor("");
    setAiRawColor("");
    setAiRawCategory("");
    setAiPalette([]);
    setConfidence(null);
    setAddSuccess(false);
    setShowGrid(false);
    setHexInput("");
    setCategorySheetVisible(false);
    // reset purchase fields too
    setPurchase({
      price: "",
      currency: "USD",
      store: "",
      dateISO: new Date().toISOString().slice(0, 10),
      notes: "",
    });
    fadeAnim.setValue(0);
  }, [fadeAnim]);

  const runAnalysis = useCallback(
    async (uri: string) => {
      setAnalyzing(true);
      try {
        const ai: any = await analyzeImage(uri);
        const rawCat = ai.category || "";
               const rawCol = ai.color || "";
        const conf = ai.confidence ?? null;

        setAiRawCategory(rawCat);
        setAiRawColor(rawCol);
        setConfidence(conf);

        // 1) try exact/fuzzy map
        let mappedCategory = fuzzyMap(rawCat, categoryMap);
        let mappedColor = fuzzyMap(rawCol, colorMap);

        // 2) fallback to suggestions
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

        // 3) set UI states
        if (mappedCategory) setCategory(mappedCategory);
        if (mappedColor) {
          setColor(mappedColor);
          if (colorSwatchHex[mappedColor]) {
            setHexInput(colorSwatchHex[mappedCategory].toUpperCase?.() ?? hexInput);
            setHexInput(colorSwatchHex[mappedColor].toUpperCase());
          }
        }

        // 4) Palette
        if (Array.isArray(ai.palette)) {
          const cleaned = ai.palette
            .filter((p: any) => p && typeof p.hex === "string")
            .slice(0, 8);
          setAiPalette(cleaned);
        } else {
          // fallback palette from names
          const fromName = suggestLikely(rawCol, colorList).slice(0, 6);
          const popularBasics = ["Black", "White", "Gray", "Navy", "Beige", "Brown"].filter(
            (n) => !fromName.includes(n)
          );
          const merged = [...fromName, ...popularBasics].slice(0, 8);
          setAiPalette(merged.map((n) => ({ name: n, hex: colorSwatchHex[n] || "#888888" })));
        }
      } catch (e: any) {
        Alert.alert("Image analysis failed", e?.message || String(e));
      } finally {
        if (mountedRef.current) setAnalyzing(false);
      }
    },
    []
  );

  const pickImage = async () => {
    if (uploading || analyzing) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission required", "Please allow access to your photos.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: MEDIA_IMAGES,
      allowsEditing: true,
      quality: 0.85,
    });
    if (!result.canceled) {
      const uri = result.assets[0].uri;
      resetForm();
      setImage(uri);
      await runAnalysis(uri);
    }
  };

  const takePhoto = async () => {
    if (uploading || analyzing) return;
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission required", "Please allow camera access.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality: 0.85,
    });
    if (!result.canceled) {
      const uri = result.assets[0].uri;
      resetForm();
      setImage(uri);
      await runAnalysis(uri);
    }
  };

  /** Ensure we have category & color; try auto-pick from suggestions as last resort */
  function ensureSelections(): { ok: boolean; finalCategory: string; finalColor: string } {
    let finalCategory = category;
    let finalColor = color;

    if (!finalCategory) {
      const sug = suggestLikely(aiRawCategory, categories);
      const best = pickBest(confidence, sug);
      if (best) finalCategory = best;
    }
    if (!finalColor) {
      const sug = suggestLikely(aiRawColor, colorList);
      const best = pickBest(confidence, sug);
      if (best) finalColor = best;
    }

    if (!finalCategory || !finalColor) {
      return { ok: false, finalCategory, finalColor };
    }
    if (finalCategory !== category) setCategory(finalCategory);
    if (finalColor !== color) {
      setColor(finalColor);
      if (colorSwatchHex[finalColor]) setHexInput(colorSwatchHex[finalColor].toUpperCase());
    }
    return { ok: true, finalCategory, finalColor };
  }

  // ---------- Duplicate detection ----------
  function findDuplicates(finalCategory: string, finalColor: string, imageHash?: string | null) {
    const byHash = imageHash
      ? existingItems.find((it) => it.imageHash && it.imageHash === imageHash)
      : undefined;

    const byMeta = existingItems.find(
      (it) => eq(it.category, finalCategory) && eq(it.color, finalColor)
    );

    return { byHash, byMeta };
  }

  async function confirmIfDuplicate(
    finalCategory: string,
    finalColor: string,
    imageHash?: string | null
  ): Promise<boolean> {
    const { byHash, byMeta } = findDuplicates(finalCategory, finalColor, imageHash);

    if (!byHash && !byMeta) return true;

    const lines: string[] = [];
    if (byHash) lines.push("• This photo matches an item you already saved.");
    if (byMeta) lines.push(`• You already have a ${finalColor} ${finalCategory}.`);

    const message =
      (lines.join("\n") || "This looks similar to an existing item.") + "\n\nAdd it anyway?";

    return await new Promise<boolean>((resolve) => {
      Alert.alert(
        "Possible duplicate",
        message,
        [
          { text: "Add anyway", onPress: () => resolve(true) },
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        ],
        { cancelable: true }
      );
    });
  }

  // ---------- Light validation + derived UI state ----------
  const validationErrors = useMemo(() => {
    return {
      image: image ? "" : "Add a photo.",
      category: category ? "" : "Select a category.",
      color: color ? "" : "Select a color.",
    };
  }, [image, category, color]);

  const isValid = useMemo(() => {
    return !validationErrors.image && !validationErrors.category && !validationErrors.color;
  }, [validationErrors]);

  const canSave = useMemo(() => {
    // Also block when at free cap
    return isValid && !atCap && !uploading && !analyzing;
  }, [isValid, atCap, uploading, analyzing]);

  // ▼▼▼ helper to save initial purchase if user entered a valid price
  const maybeSaveInitialPurchase = useCallback(
    async (uid: string, itemId: string, itemCategory: string) => {
      const priceNum = parseFloat(purchase.price);
      const hasPrice = isFinite(priceNum) && priceNum > 0;
      if (!hasPrice) return;

      const priceCents = Math.round(priceNum * 100);
      const isoOK = /^\d{4}-\d{2}-\d{2}$/.test(purchase.dateISO);
      const dateISO = isoOK ? purchase.dateISO : new Date().toISOString().slice(0, 10);
      const when = Timestamp.fromDate(new Date(`${dateISO}T00:00:00`));

      try {
        await addDoc(collection(db, "users", uid, "purchases"), {
          itemId,
          itemRefPath: `users/${uid}/wardrobeItems/${itemId}`,
          priceCents,
          currency: purchase.currency || "USD",
          store: purchase.store || "",
          notes: purchase.notes || "",
          purchaseDate: when,
          category: itemCategory || "",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.log("[Purchases] error creating initial purchase:", err);
      }
    },
    [purchase]
  );

  // ---------- Save ----------
  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;

    try {
      if (atCap) {
        Alert.alert(
          "Upgrade Required",
          `Free accounts can add up to ${FREE_LIMITS.wardrobeItems} wardrobe items. Upgrade to Pro for unlimited items.`,
          [
            {
              text: "Go Pro",
              onPress: () =>
                navigation.navigate("Subscription", { onProUpgrade: fetchWardrobeCountAndPro }),
            },
            { text: "Cancel", style: "cancel" },
          ]
        );
        return;
      }

      // Hard validation guardrails
      if (!image) {
        Alert.alert("Missing Photo", "Please add a photo of the item.");
        return;
      }
      if (!category) {
        Alert.alert("Missing Category", "Please select a category.");
        return;
      }
      if (!color) {
        Alert.alert("Missing Color", "Please select a color.");
        return;
      }

      const ready = ensureSelections();
      if (!ready.ok) {
        Alert.alert(
          "Missing Info",
          "Please select a category and color (we couldn’t confidently auto-select)."
        );
        return;
      }

      setUploading(true);
      Keyboard.dismiss();

      const uid = auth.currentUser?.uid;
      console.log(
        "[AuthDebug] handleSave uid =",
        uid || null,
        "isAnonymous=",
        (auth.currentUser as any)?.isAnonymous
      );

      if (!uid) throw new Error("User not authenticated. Please sign in and try again.");

      const net = await NetInfo.fetch();
      if (!net.isConnected) throw new Error("No network connection.");

      // ---- Resize before hashing/upload so hash reflects uploaded content
      let finalUri = image;
      try {
        const manip = await ImageManipulator.manipulateAsync(
          image,
          [{ resize: { width: 2048 } }],
          { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG }
        );
        finalUri = manip.uri;
      } catch {
        // continue with original URI
      }

      // ---- Compute MD5 hash of the local file for duplicate detection
      let imageHash: string | null = null;
      try {
        const info = await FileSystem.getInfoAsync(finalUri, { md5: true });
        imageHash = (info as any)?.md5 || null;
      } catch {
        imageHash = null;
      }

      // ---- Ask user if they want to proceed when duplicates are detected
      const proceed = await confirmIfDuplicate(ready.finalCategory, ready.finalColor, imageHash);
      if (!proceed) return;

      // ---- Upload to Storage ----
      const fileId = `${Date.now()}.jpg`; // safe filename
      const storagePath = `wardrobeItems/${uid}/${fileId}`;
      const refPath = storageRef(storage, storagePath);

      const response = await fetch(finalUri);
      const blob: any = await response.blob();
      const typeFromUri = inferImageContentType(finalUri, "image/jpeg");
      const contentType =
        (blob?.type && String(blob.type).startsWith("image/") ? blob.type : typeFromUri) ||
        "image/jpeg";

      console.log(
        "[UploadDebug] uid=",
        uid,
        " bucket=",
        app.options.storageBucket,
        " path=",
        storagePath,
        " gs://",
        `${app.options.storageBucket}/${storagePath}`,
        " bytes=",
        blob?.size,
        " type=",
        contentType
      );

      await uploadBytes(refPath, blob, { contentType });
      const imageUrl = await getDownloadURL(refPath);

      // ---- Create Firestore doc (includes imageHash; confidence may be null) ----
      const docRef = await addDoc(collection(db, "users", uid, "wardrobeItems"), {
        category: ready.finalCategory,
        color: ready.finalColor,
        imageUrl,
        imageHash: imageHash || "",
        confidence: confidence ?? null,
        aiRawColor,
        aiRawCategory,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(docRef, { id: docRef.id }, { merge: true });

      // ▼▼▼ initial purchase if price entered
      await maybeSaveInitialPurchase(uid, docRef.id, ready.finalCategory);

      // ---- Award XP for adding an item ----
      try {
        const userRef = doc(db, "users", uid);
        await setDoc(
          userRef,
          {
            xp: increment(10),          // tweak XP value as you like
            lastXpAt: serverTimestamp()
          },
          { merge: true }
        );
        console.log("[XP] Awarded 10 XP for adding wardrobe item");
      } catch (xpErr) {
        console.log("[XP] Failed to award XP on add item:", xpErr);
        // don't block the user just because XP write failed
      }

      if (!mountedRef.current) return;
      setAddSuccess(true);
      setWardrobeCount((count) => count + 1);
      setExistingItems((prev) => [
        ...prev,
        {
          id: docRef.id,
          category: ready.finalCategory,
          color: ready.finalColor,
          imageUrl,
          imageHash: imageHash || "",
        },
      ]);
      Animated.timing(fadeAnim, { toValue: 1, duration: 700, useNativeDriver: true }).start();
    } catch (e: any) {
      logStorageError(e);
      Alert.alert("Error", e?.message || "Failed to save item (see logs).");
    } finally {
      if (mountedRef.current) setUploading(false);
      savingRef.current = false;
    }
  };

  const suggestedCat = useMemo(
    () =>
      ambiguousCategory(aiRawCategory, category, confidence)
        ? suggestLikely(aiRawCategory, categories)
        : [],
    [aiRawCategory, category, confidence]
  );

  const suggestedCol = useMemo(
    () =>
      ambiguousColor(aiRawColor, color, confidence)
        ? suggestLikely(aiRawColor, colorList)
        : [],
    [aiRawColor, color, confidence]
  );

  const hexIsValid = useMemo(() => normalizeHex(hexInput) !== null, [hexInput]);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.background }}
      edges={["top", "left", "right"]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
        <View style={{ flex: 1, backgroundColor: t.colors.background }}>
          <Header onBack={() => navigation.goBack()} />

          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: t.spacing(2),
              paddingTop: t.spacing(2),
              paddingBottom: t.spacing(4),
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Pro Cap Banner */}
            {atCap && (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: withAlpha(t.colors.primary, 0.12),
                  borderRadius: t.radius.lg,
                  padding: t.spacing(1.5),
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: withAlpha(t.colors.primary, 0.25),
                  marginBottom: t.spacing(2),
                }}
              >
                <Ionicons
                  name="lock-closed"
                  size={20}
                  color={t.colors.primary}
                  style={{ marginRight: t.spacing(1) }}
                />
                <Text style={[t.textStyles.body, { color: t.colors.textPrimary, flex: 1 }]}>
                  You’ve reached the free limit ({wardrobeCount}/{FREE_LIMITS.wardrobeItems}).
                  Upgrade to add more items.
                </Text>
                <PrimaryButton
                  title="Go Pro"
                  onPress={() =>
                    navigation.navigate("Subscription", { onProUpgrade: fetchWardrobeCountAndPro })
                  }
                  style={{ height: 40, paddingHorizontal: t.spacing(2), borderRadius: t.radius.md }}
                />
              </View>
            )}

            {/* Image actions */}
            <View style={{ rowGap: t.spacing(1.5), marginBottom: t.spacing(2) }}>
              <PrimaryButton
                title="📁 Pick from Gallery"
                onPress={pickImage}
                disabled={uploading || analyzing}
              />
              <PrimaryButton
                title="📷 Take a Photo"
                onPress={takePhoto}
                disabled={uploading || analyzing}
              />
            </View>

            {/* Validation tips (top-level) */}
            {!isValid && (
              <View style={{ marginBottom: t.spacing(1) }}>
                {!image && (
                  <Text style={[t.textStyles.small, { color: t.colors.danger }]}>
                    Add a photo to continue.
                  </Text>
                )}
                {!!image && (!category || !color) && (
                  <Text style={[t.textStyles.small, { color: t.colors.danger }]}>
                    Select a category and color to continue.
                  </Text>
                )}
              </View>
            )}

            {/* AI activity inline */}
            {analyzing && (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginBottom: t.spacing(2),
                }}
              >
                <ActivityIndicator />
                <Text
                  style={[
                    t.textStyles.small,
                    { color: t.colors.textSecondary, marginLeft: t.spacing(1) },
                  ]}
                >
                  Analyzing image…
                </Text>
              </View>
            )}

            {/* Image preview card + grid toggle + retake */}
            {!!image && (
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
                    source={{ uri: image }}
                    style={{
                      width: "100%",
                      height: 260,
                      borderRadius: t.radius.md,
                      backgroundColor: withAlpha("#000", 0.05),
                    }}
                  />
                  {/* Rule-of-thirds grid overlay */}
                  {showGrid && (
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: 0,
                        bottom: 0,
                      }}
                    >
                      {/* Vertical lines */}
                      <View style={[gridLineStyle(), { left: "33.33%" }]} />
                      <View style={[gridLineStyle(), { left: "66.66%" }]} />
                      {/* Horizontal lines */}
                      <View
                        style={[
                          {
                            position: "absolute",
                            left: 0,
                            right: 0,
                            height: 1,
                            backgroundColor: withAlpha("#FFFFFF", 0.65),
                            top: "33.33%",
                          },
                        ]}
                      />
                      <View
                        style={[
                          {
                            position: "absolute",
                            left: 0,
                            right: 0,
                            height: 1,
                            backgroundColor: withAlpha("#FFFFFF", 0.65),
                            top: "66.66%",
                          },
                        ]}
                      />
                      {/* Center guide */}
                      <View
                        style={[
                          gridDotStyle(),
                          {
                            left: "50%",
                            top: "50%",
                            transform: [{ translateX: -2 }, { translateY: -2 }],
                          },
                        ]}
                      />
                    </View>
                  )}
                </View>

                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginTop: t.spacing(1),
                  }}
                >
                  <Switch
                    value={showGrid}
                    onValueChange={setShowGrid}
                    trackColor={{
                      true: withAlpha(t.colors.primary, 0.4),
                      false: withAlpha(t.colors.muted, 0.2),
                    }}
                    thumbColor={showGrid ? t.colors.primary : "#f4f3f4"}
                  />
                  <Text
                    style={[
                      t.textStyles.small,
                      { color: t.colors.textSecondary, marginLeft: 8 },
                    ]}
                  >
                    Show alignment grid
                  </Text>
                  <View style={{ flex: 1 }} />
                  <SecondaryButton
                    title="Retake"
                    onPress={takePhoto}
                    style={{ height: 40, paddingHorizontal: t.spacing(2) }}
                  />
                </View>

                {confidence !== null && (
                  <Text
                    style={[
                      t.textStyles.small,
                      { marginTop: t.spacing(1), color: t.colors.textSecondary },
                    ]}
                  >
                    AI confidence: {(confidence * 100).toFixed(1)}%
                  </Text>
                )}
              </View>
            )}

            {/* AI findings */}
            {(aiRawColor || aiRawCategory) && (
              <View style={{ marginBottom: t.spacing(1) }}>
                {!!aiRawColor && (
                  <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>
                    AI color:{" "}
                    <Text style={{ color: t.colors.accent, fontWeight: "700" }}>{aiRawColor}</Text>
                  </Text>
                )}
                {!!aiRawCategory && (
                  <Text style={[t.textStyles.body, { color: t.colors.textPrimary }]}>
                    AI category:{" "}
                    <Text style={{ color: t.colors.accent, fontWeight: "700" }}>
                      {aiRawCategory}
                    </Text>
                  </Text>
                )}
              </View>
            )}

            {/* Dominant Palette (from AI or fallback) */}
            {aiPalette.length > 0 && (
              <View style={{ marginBottom: t.spacing(2) }}>
                <Text
                  style={[
                    t.textStyles.h3,
                    {
                      color: t.colors.textPrimary,
                      fontWeight: "600",
                      marginBottom: 6,
                    },
                  ]}
                >
                  Suggested Palette
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  {aiPalette.map((p, idx) => (
                    <SecondaryButton
                      key={`${p.hex}-${idx}`}
                      title={p.name ? `${p.name}` : p.hex}
                      onPress={() => {
                        const knownName =
                          Object.keys(colorSwatchHex).find(
                            (k) => colorSwatchHex[k].toUpperCase() === p.hex.toUpperCase()
                          ) || "";
                        if (knownName) {
                          setColor(knownName);
                          setHexInput(colorSwatchHex[knownName]);
                        } else {
                          setColor(p.name || "Custom");
                          setHexInput(p.hex.toUpperCase());
                        }
                      }}
                      style={{
                        backgroundColor: p.hex,
                        marginRight: t.spacing(1),
                        marginBottom: t.spacing(1),
                        borderColor: "transparent",
                      }}
                      textStyle={{
                        color: contrastText(p.hex),
                        fontWeight: "700",
                      }}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Extra suggestions (name-based) */}
            {suggestedCol.length > 0 && (
              <View style={{ marginBottom: t.spacing(1) }}>
                <Text
                  style={[
                    t.textStyles.h3,
                    {
                      color: t.colors.textPrimary,
                      fontWeight: "600",
                      marginBottom: 6,
                    },
                  ]}
                >
                  Quick Picks
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  {suggestedCol.map((col) => (
                    <SecondaryButton
                      key={col}
                      title={col}
                      onPress={() => {
                        setColor(col);
                        setHexInput((colorSwatchHex[col] || "#").toUpperCase());
                      }}
                      style={{
                        backgroundColor: colorSwatchHex[col] || t.colors.background,
                        marginRight: t.spacing(1),
                        marginBottom: t.spacing(1),
                        borderColor: "transparent",
                      }}
                      textStyle={{
                        color: contrastText(colorSwatchHex[col]),
                        fontWeight: "700",
                      }}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Category Picker (custom sheet) */}
            <Text
              style={[
                t.textStyles.h3,
                {
                  color: t.colors.textPrimary,
                  fontWeight: "600",
                  marginTop: t.spacing(2),
                  marginBottom: 6,
                },
              ]}
            >
              Category
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                if (!image) {
                  Alert.alert(
                    "Add a photo first",
                    "Snap or pick a photo so we can match the category."
                  );
                  return;
                }
                setCategorySheetVisible(true);
              }}
              style={{
                backgroundColor: t.colors.cardBackground,
                borderRadius: t.radius.md,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: withAlpha(t.colors.muted, 0.25),
                paddingHorizontal: 12,
                paddingVertical: 12,
                flexDirection: "row",
                alignItems: "center",
                opacity: image ? 1 : 0.6,
              }}
            >
              <Text
                style={{
                  flex: 1,
                  color: category
                    ? t.colors.textPrimary
                    : withAlpha(t.colors.textSecondary, 0.75),
                }}
              >
                {category || "Select Category"}
              </Text>
              <Ionicons name="chevron-down" size={18} color={t.colors.textPrimary} />
            </TouchableOpacity>
            {!category && !!image && (
              <Text
                style={[
                  t.textStyles.small,
                  { color: t.colors.danger, marginTop: 6 },
                ]}
              >
                {validationErrors.category}
              </Text>
            )}

            {/* Color Swatches */}
            <Text
              style={[
                t.textStyles.h3,
                {
                  color: t.colors.textPrimary,
                  fontWeight: "600",
                  marginTop: t.spacing(2),
                  marginBottom: 6,
                },
              ]}
            >
              Color
            </Text>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                marginBottom: t.spacing(1),
              }}
            >
              {colorList.map((col) => {
                const selected = color === col;
                const bg = colorSwatchHex[col];
                return (
                  <SecondaryButton
                    key={col}
                    title={selected ? `✓ ${col}` : col}
                    onPress={() => {
                      setColor(col);
                      setHexInput((bg || "").toUpperCase());
                    }}
                    style={{
                      backgroundColor: bg,
                      borderColor: selected ? t.colors.accent : "transparent",
                      marginRight: t.spacing(1),
                      marginBottom: t.spacing(1),
                    }}
                    textStyle={{ color: contrastText(bg), fontWeight: "700" }}
                  />
                );
              })}
            </View>
            {!color && !!image && (
              <Text
                style={[
                  t.textStyles.small,
                  { color: t.colors.danger, marginBottom: t.spacing(1) },
                ]}
              >
                {validationErrors.color}
              </Text>
            )}

            {/* Manual HEX entry */}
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
              <Text
                style={[
                  t.textStyles.body,
                  { color: t.colors.textPrimary, marginBottom: 6 },
                ]}
              >
                Or enter a HEX color
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 6,
                    backgroundColor: hexIsValid
                      ? (normalizeHex(hexInput) as string)
                      : withAlpha("#000", 0.06),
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
                      Alert.alert("Invalid HEX", "Enter a color like #112233 or #123.");
                      return;
                    }
                    setColor("Custom");
                    setHexInput(norm);
                  }}
                  style={{
                    marginLeft: 8,
                    height: 44,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                  }}
                />
              </View>
              {!hexIsValid && hexInput.length > 0 && (
                <Text
                  style={[
                    t.textStyles.small,
                    { color: t.colors.danger, marginTop: 6 },
                  ]}
                >
                  Invalid HEX — try formats like #1A2B3C or #ABC
                </Text>
              )}
            </View>

            {/* ▼▼▼ Purchase fields (Budget Tracker) */}
            <PurchaseFields value={purchase} onChange={setPurchase} showErrors />

            {/* Save */}
            <PrimaryButton
              title={
                uploading
                  ? "Saving..."
                  : canSave
                  ? "💾 Save Item"
                  : "Select photo, category & color"
              }
              onPress={handleSave}
              disabled={!canSave}
              style={{ marginTop: t.spacing(2), opacity: canSave ? 1 : 0.7 }}
            />

            {/* Success message */}
            {addSuccess && (
              <Animated.View
                style={{
                  opacity: fadeAnim,
                  alignItems: "center",
                  marginTop: t.spacing(2),
                }}
              >
                <Text
                  style={[
                    t.textStyles.body,
                    { color: t.colors.success, marginBottom: t.spacing(1) },
                  ]}
                >
                  Item added!
                </Text>
                <SecondaryButton title="Add Another" onPress={resetForm} />
              </Animated.View>
            )}
          </ScrollView>

          {/* Category sheet modal */}
          <Modal
            visible={categorySheetVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setCategorySheetVisible(false)}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPressOut={() => setCategorySheetVisible(false)}
              style={{
                flex: 1,
                backgroundColor: withAlpha("#000000", 0.4),
                justifyContent: "flex-end",
              }}
            >
              <View
                style={{
                  maxHeight: "70%",
                  backgroundColor: t.colors.white,
                  borderTopLeftRadius: t.radius.lg,
                  borderTopRightRadius: t.radius.lg,
                  paddingHorizontal: t.spacing(2),
                  paddingTop: t.spacing(1.5),
                  paddingBottom: t.spacing(3),
                }}
              >
                {/* Handle bar */}
                <View
                  style={{
                    alignSelf: "center",
                    width: 40,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: withAlpha(t.colors.muted, 0.6),
                    marginBottom: t.spacing(1),
                  }}
                />

                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginBottom: t.spacing(1),
                  }}
                >
                  <Text
                    style={[
                      t.textStyles.h3,
                      { flex: 1, color: t.colors.textPrimary, fontWeight: "700" },
                    ]}
                  >
                    Choose a category
                  </Text>
                  {category ? (
                    <TouchableOpacity
                      onPress={() => setCategory("")}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text
                        style={[
                          t.textStyles.small,
                          { color: t.colors.accent, fontWeight: "600" },
                        ]}
                      >
                        Clear
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Smart suggestions */}
                {suggestedCat.length > 0 && (
                  <View style={{ marginBottom: t.spacing(1.5) }}>
                    <Text
                      style={[
                        t.textStyles.small,
                        {
                          color: t.colors.textSecondary,
                          marginBottom: 6,
                        },
                      ]}
                    >
                      Smart picks based on the photo
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                      {suggestedCat.slice(0, 4).map((catName) => (
                        <SecondaryButton
                          key={`sugg-${catName}`}
                          title={catName}
                          onPress={() => {
                            setCategory(catName);
                            setCategorySheetVisible(false);
                          }}
                          style={{
                            marginRight: t.spacing(1),
                            marginBottom: t.spacing(1),
                            borderColor: withAlpha(t.colors.accent, 0.6),
                          }}
                        />
                      ))}
                    </View>
                  </View>
                )}

                <ScrollView
                  showsVerticalScrollIndicator
                  keyboardShouldPersistTaps="handled"
                >
                  {categories.map((catName) => {
                    const selected = catName === category;
                    return (
                      <TouchableOpacity
                        key={catName}
                        onPress={() => {
                          setCategory(catName);
                          setCategorySheetVisible(false);
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          paddingVertical: 10,
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: withAlpha(t.colors.muted, 0.2),
                        }}
                      >
                        <Text
                          style={[
                            t.textStyles.body,
                            {
                              flex: 1,
                              color: selected
                                ? t.colors.accent
                                : t.colors.textPrimary,
                              fontWeight: selected ? "700" : "400",
                            },
                          ]}
                        >
                          {catName}
                        </Text>
                        {selected && (
                          <Ionicons
                            name="checkmark"
                            size={18}
                            color={t.colors.accent}
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </TouchableOpacity>
          </Modal>

          {/* Upload overlay */}
          {uploading && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                bottom: 0,
                backgroundColor: withAlpha("#000", 0.1),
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
