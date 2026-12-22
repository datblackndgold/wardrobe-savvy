// src/screens/VirtualTryOnScreen.tsx
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  TextInput,
  Alert,
  Platform,
  Keyboard,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
  ScrollView,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import ViewShot from "react-native-view-shot";
import Toast from "react-native-toast-message";
import { useNavigation, useFocusEffect } from "@react-navigation/native";

import { auth, db } from "../firebase.ts";
import { collection, onSnapshot, query, orderBy } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { useTheme } from "../context/ThemeContext.tsx";

import TryOnCanvas from "../components/TryOnCanvas.tsx";
import {
  type TryOnItemSnapshot,
  type TryOnTransform,
  saveTryOnToCloud,
} from "../utils/tryOn/saveTryOn.ts";

// ✅ Backfill cutouts from Try-On screen
import { removeBackgroundForWardrobeItem } from "../utils/tryOn/removeBackground.ts";

// ✅ Pro limits
import { getLimits } from "../utils/proLimits.ts";

type WardrobeItem = {
  id: string;
  imageUrl: string;
  tryOnPngUrl?: string | null;

  // optional pipeline metadata
  tryOnStatus?: "none" | "pending" | "ready" | "failed" | string;
  tryOnError?: string | null;

  category: string;
  color: string;
  confidence?: number | null;
};

const MOODS = ["Confident", "Chill", "Business", "Date Night", "Bold", "Minimal", "Athleisure"];

const DEFAULT_T: TryOnTransform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

// --- Helper: treat ANY active entitlement as Pro if specific ID isn't present
function anyActiveEntitlement(info: any): boolean {
  try {
    const active = info?.entitlements?.active ?? {};
    return Object.keys(active).length > 0;
  } catch {
    return false;
  }
}

export default function VirtualTryOnScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  // ✅ DEV BYPASS so you can test this screen in Expo Go without RevenueCat blocking you
  const BYPASS_VTO_PAYWALL_IN_DEV = true;

  const isDevEnv = __DEV__;

  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [basePhotoUri, setBasePhotoUri] = useState<string | null>(null);
  const [mood, setMood] = useState<string>(MOODS[0]);
  const [note, setNote] = useState("");

  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [itemTransforms, setItemTransforms] = useState<Record<string, TryOnTransform>>({});

  const [search, setSearch] = useState("");
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);

  // preferCutouts affects which image URL is used for overlays
  const [preferCutouts, setPreferCutouts] = useState(true);

  // ✅ true = filter list to only items that have ready cutouts
  const [cutoutsOnly, setCutoutsOnly] = useState(false);

  // ✅ generate/backfill state
  const [generating, setGenerating] = useState(false);
  const [genDone, setGenDone] = useState(0);
  const [genTotal, setGenTotal] = useState(0);

  // ✅ Pro state + limits
  const [isPro, setIsPro] = useState(false);
  const [limits, setLimits] = useState(getLimits(false));

  // ✅ Manual keyboard lift (fixes Expo Go Android overlay)
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const viewShotRef = useRef<any>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      setKeyboardHeight(e?.endCoordinates?.height ?? 0);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Effective limits:
  // - In dev with bypass on, treat you like Pro so you can test everything.
  const effectiveLimits = useMemo(() => {
    if (isDevEnv && BYPASS_VTO_PAYWALL_IN_DEV) return getLimits(true);
    return limits;
  }, [limits, isDevEnv]);

  const maxTryOnItems = useMemo(() => {
    const n = effectiveLimits.virtualTryOnMaxItemsPerTryOn;
    if (!Number.isFinite(n)) return 5;
    return clamp(n, 1, 8); // safety cap for UI/perf
  }, [effectiveLimits]);

  // ✅ Gate access inside the screen (prevents bypass)
  const checkTryOnAccess = useCallback(async () => {
    if (isDevEnv && BYPASS_VTO_PAYWALL_IN_DEV) {
      setIsPro(true);
      setLimits(getLimits(true));
      return;
    }

    try {
      // Dynamic import so Expo Go won’t crash at startup if native RC isn’t ready.
      const purchases = await import("../utils/purchases.ts");
      purchases.ensureConfigured?.();

      const info = await purchases.getCustomerInfo?.();
      const pro =
        purchases.hasActiveEntitlement?.(info as any, purchases.ENTITLEMENT_ID) ||
        anyActiveEntitlement(info);

      setIsPro(!!pro);
      const nextLimits = getLimits(!!pro);
      setLimits(nextLimits);

      if (!nextLimits.virtualTryOnEnabled) {
        Toast.show({
          type: "info",
          text1: "Pro required",
          text2: "You need Pro to use Virtual Try-On.",
        });
        navigation.navigate("Subscription");
      }
    } catch (e) {
      // If we can’t verify (network/native), treat as Free and route to paywall
      setIsPro(false);
      setLimits(getLimits(false));
      Toast.show({
        type: "info",
        text1: "Pro required",
        text2: "You need Pro to use Virtual Try-On.",
      });
      navigation.navigate("Subscription");
    }
  }, [navigation, isDevEnv]);

  useFocusEffect(
    useCallback(() => {
      checkTryOnAccess();
    }, [checkTryOnAccess])
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUid(u?.uid ?? null);
    });
    return unsub;
  }, []);

  // ✅ Live wardrobe subscription
  useEffect(() => {
    if (!uid) {
      setItems([]);
      setSelectedIds([]);
      setActiveId(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    const colRef = collection(db, "users", uid, "wardrobeItems");

    let unsub: (() => void) | null = null;

    // Try ordered snapshot first
    try {
      const qRef = query(colRef, orderBy("createdAt", "desc"));
      unsub = onSnapshot(
        qRef,
        (snap) => {
          const rows: WardrobeItem[] = snap.docs
            .map((d) => {
              const data = d.data() as any;
              const imageUrl = data?.imageUrl || data?.downloadUrl || data?.photoUrl || "";
              if (!imageUrl) return null;

              const tryOnPngUrl = data?.tryOnPngUrl ?? null;
              const tryOnStatus = data?.tryOnStatus ?? (tryOnPngUrl ? "ready" : "none");

              return {
                id: d.id,
                imageUrl,
                tryOnPngUrl,
                tryOnStatus,
                tryOnError: data?.tryOnError ?? null,
                category: data?.category || "unknown",
                color: data?.color || "unknown",
                confidence: typeof data?.confidence === "number" ? data.confidence : null,
              } as WardrobeItem;
            })
            .filter(Boolean) as WardrobeItem[];

          setItems(rows);
          setSelectedIds((prev) => prev.filter((id) => rows.some((x) => x.id === id)));
          setActiveId((prev) => (prev && rows.some((x) => x.id === prev) ? prev : null));
          setLoading(false);
        },
        (err) => {
          console.warn("[VirtualTryOn] onSnapshot orderBy failed:", err);
          setLoading(false);
        }
      );
    } catch (e) {
      console.warn("[VirtualTryOn] query(orderBy) failed:", e);
      unsub = null;
    }

    // Fallback unordered subscription
    if (!unsub) {
      unsub = onSnapshot(
        colRef,
        (snap) => {
          const rows: WardrobeItem[] = snap.docs
            .map((d) => {
              const data = d.data() as any;
              const imageUrl = data?.imageUrl || data?.downloadUrl || data?.photoUrl || "";
              if (!imageUrl) return null;

              const tryOnPngUrl = data?.tryOnPngUrl ?? null;
              const tryOnStatus = data?.tryOnStatus ?? (tryOnPngUrl ? "ready" : "none");

              return {
                id: d.id,
                imageUrl,
                tryOnPngUrl,
                tryOnStatus,
                tryOnError: data?.tryOnError ?? null,
                category: data?.category || "unknown",
                color: data?.color || "unknown",
                confidence: typeof data?.confidence === "number" ? data.confidence : null,
              } as WardrobeItem;
            })
            .filter(Boolean) as WardrobeItem[];

          setItems(rows);
          setSelectedIds((prev) => prev.filter((id) => rows.some((x) => x.id === id)));
          setActiveId((prev) => (prev && rows.some((x) => x.id === prev) ? prev : null));
          setLoading(false);
        },
        (err) => {
          console.warn("[VirtualTryOn] onSnapshot fallback failed:", err);
          setLoading(false);
        }
      );
    }

    return () => {
      try {
        unsub?.();
      } catch {}
    };
  }, [uid]);

  const cutoutsReady = useMemo(() => items.filter((x) => !!x.tryOnPngUrl).length, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    let arr = items;

    if (showSelectedOnly) {
      const set = new Set(selectedIds);
      arr = arr.filter((x) => set.has(x.id));
    }

    if (cutoutsOnly) {
      arr = arr.filter((x) => !!x.tryOnPngUrl);
    }

    if (!q) return arr;

    return arr.filter((x) => {
      const hay = `${x.category} ${x.color}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, showSelectedOnly, selectedIds, cutoutsOnly]);

  const selectedItems: WardrobeItem[] = useMemo(() => {
    const map = new Map(items.map((x) => [x.id, x]));
    return selectedIds.map((id) => map.get(id)).filter(Boolean) as WardrobeItem[];
  }, [items, selectedIds]);

  const snapshots: TryOnItemSnapshot[] = useMemo(() => {
    return selectedItems.map((x, idx) => {
      const t0 =
        itemTransforms[x.id] ??
        ({
          ...DEFAULT_T,
          x: DEFAULT_T.x + idx * 10,
          y: DEFAULT_T.y + idx * 10,
        } as TryOnTransform);

      const overlayUrl = preferCutouts && x.tryOnPngUrl ? String(x.tryOnPngUrl) : String(x.imageUrl);

      return {
        id: x.id,
        imageUrl: overlayUrl,
        category: x.category,
        color: x.color,
        confidence: typeof x.confidence === "number" ? x.confidence : undefined,
        transform: t0,
      };
    });
  }, [selectedItems, itemTransforms, preferCutouts]);

  const ensureTransform = useCallback((id: string) => {
    setItemTransforms((prev) => {
      if (prev[id]) return prev;
      return { ...prev, [id]: { ...DEFAULT_T } };
    });
  }, []);

  async function pickBasePhoto(from: "library" | "camera") {
    try {
      if (from === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Toast.show({
            type: "error",
            text1: "Permission needed",
            text2: "Please allow camera access to take a base photo.",
          });
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Toast.show({
            type: "error",
            text1: "Permission needed",
            text2: "Please allow photo access to use Try-On.",
          });
          return;
        }
      }

      const res =
        from === "camera"
          ? await ImagePicker.launchCameraAsync({
              allowsEditing: true,
              quality: 1,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images, // keeping your choice
              allowsEditing: true,
              quality: 1,
            });

      if (res.canceled) return;
      const uri = res.assets?.[0]?.uri;
      if (uri) setBasePhotoUri(uri);
    } catch (e) {
      console.warn("[VirtualTryOn] pickBasePhoto failed:", e);
    }
  }

  function toggleSelect(item: WardrobeItem) {
    setSelectedIds((prev) => {
      const exists = prev.includes(item.id);

      if (exists) {
        const next = prev.filter((id) => id !== item.id);
        if (activeId === item.id) setActiveId(next[0] ?? null);
        return next;
      }

      if (prev.length >= maxTryOnItems) {
        Toast.show({
          type: "info",
          text1: "Limit reached",
          text2: `Try-On currently supports up to ${maxTryOnItems} items.`,
        });
        return prev;
      }

      setActiveId(item.id);

      setItemTransforms((p) => {
        if (p[item.id]) return p;
        return {
          ...p,
          [item.id]: { ...DEFAULT_T, x: prev.length * 10, y: prev.length * 10, scale: 1 },
        };
      });

      return [...prev, item.id];
    });
  }

  const onChangeItemTransform = useCallback((id: string, tr: TryOnTransform) => {
    setItemTransforms((prev) => ({ ...prev, [id]: tr }));
  }, []);

  const activeTransform = useMemo(() => {
    if (!activeId) return null;
    return itemTransforms[activeId] ?? DEFAULT_T;
  }, [activeId, itemTransforms]);

  const nudgeActive = useCallback(
    (patch: Partial<TryOnTransform>) => {
      if (!activeId) return;
      setItemTransforms((prev) => {
        const cur = prev[activeId] ?? DEFAULT_T;
        const next: TryOnTransform = {
          x: typeof patch.x === "number" ? patch.x : cur.x,
          y: typeof patch.y === "number" ? patch.y : cur.y,
          scale: typeof patch.scale === "number" ? patch.scale : cur.scale,
          rotation: typeof patch.rotation === "number" ? patch.rotation : cur.rotation,
          opacity: typeof patch.opacity === "number" ? patch.opacity : cur.opacity,
        };
        next.scale = clamp(next.scale, 0.2, 4);
        next.opacity = clamp(next.opacity, 0.05, 1);
        return { ...prev, [activeId]: next };
      });
    },
    [activeId]
  );

  const resetActive = useCallback(() => {
    if (!activeId) return;
    setItemTransforms((prev) => ({ ...prev, [activeId]: { ...DEFAULT_T } }));
  }, [activeId]);

  const clearAll = useCallback(() => {
    Alert.alert("Clear selection?", "This will remove all selected items from the canvas.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => {
          setSelectedIds([]);
          setActiveId(null);
          setItemTransforms({});
        },
      },
    ]);
  }, []);

  const moveActiveLayer = useCallback(
    (dir: "up" | "down") => {
      if (!activeId) return;
      setSelectedIds((prev) => {
        const i = prev.indexOf(activeId);
        if (i < 0) return prev;
        const j = dir === "up" ? i + 1 : i - 1;
        if (j < 0 || j >= prev.length) return prev;

        const next = [...prev];
        const tmp = next[i];
        next[i] = next[j];
        next[j] = tmp;
        return next;
      });
    },
    [activeId]
  );

  async function saveTryOn() {
    if (savingRef.current) return;
    if (!uid) {
      Toast.show({ type: "error", text1: "Not signed in" });
      return;
    }
    if (!basePhotoUri) {
      Toast.show({ type: "error", text1: "Add a base photo first" });
      return;
    }
    if (!snapshots.length) {
      Toast.show({ type: "error", text1: "Pick at least 1 clothing item" });
      return;
    }

    // Safety gate
    if (!effectiveLimits.virtualTryOnEnabled && !(isDevEnv && BYPASS_VTO_PAYWALL_IN_DEV)) {
      Toast.show({ type: "info", text1: "Pro required", text2: "You need Pro to use Virtual Try-On." });
      navigation.navigate("Subscription");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      // Let React hide editing controls before capturing the final composition.
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const compositeUri: string | undefined = await viewShotRef.current?.capture?.();
      if (!compositeUri) throw new Error("The preview isn't ready. Please try saving again.");

      const result = await saveTryOnToCloud({
        uid,
        mood,
        items: snapshots,
        basePhotoUri,
        compositeUri: compositeUri ?? null,
        note: note?.trim() ? note.trim() : null,
      });

      Toast.show({
        type: "success",
        text1: "Try-On saved",
        text2: `Saved as ${result.tryOnId.slice(0, 6)}…`,
      });
    } catch (e: any) {
      console.warn("[VirtualTryOn] saveTryOn failed:", e);
      Toast.show({
        type: "error",
        text1: "Save failed",
        text2: e?.message || "Please try again.",
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // ✅ Backfill cutouts for all items missing tryOnPngUrl
  const generateMissingCutouts = useCallback(async () => {
    if (!uid) {
      Toast.show({ type: "error", text1: "Not signed in" });
      return;
    }
    if (generating) return;

    // Gate cutout generation
    if (!effectiveLimits.virtualTryOnCanGenerateCutouts && !(isDevEnv && BYPASS_VTO_PAYWALL_IN_DEV)) {
      Toast.show({
        type: "info",
        text1: "Pro required",
        text2: "Upgrade to Pro to generate cutouts.",
      });
      navigation.navigate("Subscription");
      return;
    }

    const missing = items.filter((x) => !x.tryOnPngUrl);
    if (!missing.length) {
      Toast.show({ type: "success", text1: "All cutouts ready" });
      return;
    }

    Alert.alert(
      "Generate cutouts?",
      `This will create transparent PNG cutouts for ${missing.length} item(s).`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Generate",
          onPress: async () => {
            setGenerating(true);
            setGenDone(0);
            setGenTotal(missing.length);

            try {
              for (let i = 0; i < missing.length; i++) {
                const it = missing[i];

                setItems((prev) =>
                  prev.map((x) =>
                    x.id === it.id ? { ...x, tryOnStatus: "pending", tryOnError: null } : x
                  )
                );

                try {
                  const url = await removeBackgroundForWardrobeItem(it.id, false);

                  setItems((prev) =>
                    prev.map((x) =>
                      x.id === it.id
                        ? { ...x, tryOnPngUrl: url, tryOnStatus: "ready", tryOnError: null }
                        : x
                    )
                  );
                } catch (err: any) {
                  const msg = String(err?.message || err || "cutout failed");
                  setItems((prev) =>
                    prev.map((x) =>
                      x.id === it.id ? { ...x, tryOnStatus: "failed", tryOnError: msg } : x
                    )
                  );
                }

                setGenDone(i + 1);
              }

              Toast.show({
                type: "success",
                text1: "Cutouts complete",
                text2: "Your wardrobe cutouts have been generated.",
              });
            } finally {
              setGenerating(false);
              setTimeout(() => {
                setGenDone(0);
                setGenTotal(0);
              }, 700);
            }
          },
        },
      ]
    );
  }, [uid, generating, items, effectiveLimits, navigation, isDevEnv]);

  const TEXT = t.colors.textPrimary;
  const MUTED = t.colors.textSecondary;
  const CARD = t.colors.white;

  const activeLabel = useMemo(() => {
    if (!activeId) return "";
    const it = items.find((x) => x.id === activeId);
    if (!it) return activeId;
    return `${it.category} • ${it.color}`;
  }, [activeId, items]);

  const ROT_STEP = 5;
  const SCALE_STEP = 0.08;
  const OP_STEP = 0.08;

  // iOS offset only (Android handled by manual keyboard lift)
  const keyboardOffset = Platform.OS === "ios" ? insets.top + 10 : 0;

  // ✅ Manual lift for Android so keyboard never covers bottom actions/picker
  const androidLift = Platform.OS === "android" ? keyboardHeight : 0;

  // Extra bottom padding so the picker area is always scrollable above the action bar + keyboard
  const EXTRA_BOTTOM = 140;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.colors.background }]}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={keyboardOffset}
        >
          {/* TOP: fixed header + canvas */}
          <View style={styles.header}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={[t.textStyles.h2, { color: TEXT }]}>Virtual Try-On</Text>
                <Text style={[t.textStyles.small, { color: MUTED }]}>
                  Pick a base photo + clothing items, adjust overlays, then save.
                </Text>
                <Text style={[t.textStyles.small, { color: MUTED, marginTop: 6 }]}>
                  Cutouts: {cutoutsReady}/{items.length} ready
                  {generating && genTotal > 0 ? ` • Generating ${genDone}/${genTotal}…` : ""}
                </Text>
              </View>

              <TouchableOpacity
                onPress={generateMissingCutouts}
                disabled={generating || loading || items.length === 0 || cutoutsReady === items.length}
                style={[
                  styles.genBtn,
                  {
                    backgroundColor:
                      generating || cutoutsReady === items.length ? t.colors.muted : t.colors.primary,
                    opacity: generating || cutoutsReady === items.length ? 0.65 : 1,
                  },
                ]}
              >
                <Text style={{ color: "#fff", fontWeight: "900" }}>
                  {cutoutsReady === items.length ? "Ready" : generating ? "Working…" : "Generate"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.canvasWrap, { backgroundColor: CARD, borderColor: t.colors.border }]}>
            {!basePhotoUri ? (
              <View style={styles.pickPhotoWrap}>
                <TouchableOpacity
                  onPress={() => pickBasePhoto("library")}
                  style={[
                    styles.pickPhotoBtn,
                    { backgroundColor: t.colors.muted, borderColor: t.colors.border },
                  ]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Pick from Library</Text>
                  <Text style={{ color: MUTED, marginTop: 6, textAlign: "center" }}>
                    Best: clear, front-facing full-body shot.
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => pickBasePhoto("camera")}
                  style={[
                    styles.pickPhotoBtn,
                    { backgroundColor: t.colors.muted, borderColor: t.colors.border },
                  ]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Take a Photo</Text>
                  <Text style={{ color: MUTED, marginTop: 6, textAlign: "center" }}>
                    Use good lighting for best results.
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <ViewShot
                ref={viewShotRef}
                style={{ width: "100%", height: "100%" }}
                options={{ format: "jpg", quality: 0.92, result: "tmpfile" }}
              >
                <TryOnCanvas
                  basePhotoUri={basePhotoUri}
                  items={snapshots}
                  activeId={activeId}
                  onSetActive={(id) => setActiveId(id)}
                  onChangeItemTransform={onChangeItemTransform}
                  isExporting={saving}
                />
              </ViewShot>
            )}

            {!!activeId && (
              <View style={[styles.activeBar, { borderTopColor: t.colors.border, backgroundColor: CARD }]}>
                <Text style={[t.textStyles.small, { color: MUTED, flex: 1 }]} numberOfLines={1}>
                  Active: <Text style={{ color: TEXT, fontWeight: "900" }}>{activeLabel}</Text>
                </Text>

                <TouchableOpacity onPress={() => moveActiveLayer("down")} style={[styles.ctrlBtn, { backgroundColor: t.colors.muted }]}>
                  <Text style={{ color: TEXT, fontWeight: "900" }}>↓</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={() => moveActiveLayer("up")} style={[styles.ctrlBtn, { backgroundColor: t.colors.muted }]}>
                  <Text style={{ color: TEXT, fontWeight: "900" }}>↑</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={resetActive} style={[styles.ctrlBtn, { backgroundColor: t.colors.muted }]}>
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Reset</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* ✅ BOTTOM: scrollable content so keyboard can’t trap it off-screen */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingBottom: EXTRA_BOTTOM + insets.bottom + androidLift,
            }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {!!activeId && !!activeTransform && (
              <View style={[styles.nudgeRow, { borderColor: t.colors.border }]}>
                <TouchableOpacity
                  onPress={() => nudgeActive({ rotation: (activeTransform.rotation ?? 0) - ROT_STEP })}
                  style={[styles.pillBtn, { backgroundColor: t.colors.muted }]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Rotate −</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => nudgeActive({ rotation: (activeTransform.rotation ?? 0) + ROT_STEP })}
                  style={[styles.pillBtn, { backgroundColor: t.colors.muted }]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Rotate +</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => nudgeActive({ scale: (activeTransform.scale ?? 1) - SCALE_STEP })}
                  style={[styles.pillBtn, { backgroundColor: t.colors.muted }]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Scale −</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => nudgeActive({ scale: (activeTransform.scale ?? 1) + SCALE_STEP })}
                  style={[styles.pillBtn, { backgroundColor: t.colors.muted }]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Scale +</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => nudgeActive({ opacity: (activeTransform.opacity ?? 1) - OP_STEP })}
                  style={[styles.pillBtn, { backgroundColor: t.colors.muted }]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Opacity −</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => nudgeActive({ opacity: (activeTransform.opacity ?? 1) + OP_STEP })}
                  style={[styles.pillBtn, { backgroundColor: t.colors.muted }]}
                >
                  <Text style={{ color: TEXT, fontWeight: "900" }}>Opacity +</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={[styles.row, { borderColor: t.colors.border }]}>
              <Text style={[t.textStyles.body, { color: TEXT, fontWeight: "800" }]}>Mood:</Text>

              {/* ✅ Horizontal ScrollView (more reliable than nested FlatList) */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingHorizontal: 6 }}
              >
                {MOODS.map((m) => {
                  const active = m === mood;
                  return (
                    <TouchableOpacity
                      key={m}
                      onPress={() => setMood(m)}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: active ? t.colors.primary : t.colors.muted,
                          borderColor: t.colors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? "#fff" : TEXT, fontWeight: "800" }}>{m}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <View style={[styles.noteWrap, { borderColor: t.colors.border, backgroundColor: CARD }]}>
              <Text style={[t.textStyles.small, { color: MUTED, marginBottom: 6 }]}>Note (optional)</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Example: 'For Friday dinner' or 'Try with white sneakers'"
                placeholderTextColor={MUTED}
                style={[styles.note, { color: TEXT }]}
                returnKeyType="done"
                blurOnSubmit
                onSubmitEditing={Keyboard.dismiss}
              />
            </View>

            <View style={styles.listHeader}>
              <Text style={[t.textStyles.body, { color: TEXT, fontWeight: "900" }]}>
                Pick items to overlay ({selectedIds.length}/{maxTryOnItems})
              </Text>

              <View style={styles.filtersRow}>
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search (ex: hoodie, black)…"
                  placeholderTextColor={MUTED}
                  style={[
                    styles.search,
                    {
                      color: TEXT,
                      borderColor: t.colors.border,
                      backgroundColor: CARD,
                    },
                  ]}
                  returnKeyType="search"
                  blurOnSubmit
                  onSubmitEditing={Keyboard.dismiss}
                />

                <TouchableOpacity
                  onPress={() => setShowSelectedOnly((p) => !p)}
                  style={[
                    styles.filterBtn,
                    { backgroundColor: showSelectedOnly ? t.colors.primary : t.colors.muted },
                  ]}
                >
                  <Text style={{ color: showSelectedOnly ? "#fff" : TEXT, fontWeight: "900" }}>
                    {showSelectedOnly ? "Selected" : "All"}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setPreferCutouts((p) => !p)}
                  style={[
                    styles.filterBtn,
                    { backgroundColor: preferCutouts ? t.colors.primary : t.colors.muted },
                  ]}
                >
                  <Text style={{ color: preferCutouts ? "#fff" : TEXT, fontWeight: "900" }}>Prefer PNG</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setCutoutsOnly((p) => !p)}
                  style={[
                    styles.filterBtn,
                    { backgroundColor: cutoutsOnly ? t.colors.primary : t.colors.muted },
                  ]}
                >
                  <Text style={{ color: cutoutsOnly ? "#fff" : TEXT, fontWeight: "900" }}>PNG Only</Text>
                </TouchableOpacity>
              </View>

              {!!activeId && (
                <Text style={[t.textStyles.small, { color: MUTED, marginTop: 6 }]}>
                  Tip: Tap an item to select/deselect. Long-press a selected item to make it active.
                </Text>
              )}
            </View>

            {loading ? (
              <View style={{ padding: 20 }}>
                <ActivityIndicator />
              </View>
            ) : filteredItems.length === 0 ? (
              <View style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
                <Text style={{ color: MUTED }}>No wardrobe items found.</Text>
              </View>
            ) : (
              // ✅ Horizontal ScrollView instead of FlatList (fixes "missing picker" on Android keyboard)
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 10 }}
              >
                {filteredItems.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  const isActive = activeId === item.id;

                  const thumbUrl =
                    preferCutouts && item.tryOnPngUrl ? item.tryOnPngUrl : item.imageUrl;

                  const hasPng = !!item.tryOnPngUrl;
                  const status = String(item.tryOnStatus || (hasPng ? "ready" : "none")).toLowerCase();

                  let badge = hasPng ? "PNG" : "IMG";
                  if (status === "pending") badge = "PENDING";
                  if (status === "failed") badge = "FAIL";

                  return (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => toggleSelect(item)}
                      onLongPress={() => {
                        if (isSelected) {
                          setActiveId(item.id);
                          ensureTransform(item.id);
                        }
                      }}
                      delayLongPress={Platform.OS === "ios" ? 250 : 300}
                      style={[
                        styles.itemCard,
                        {
                          backgroundColor: CARD,
                          borderColor: isActive
                            ? "#111"
                            : isSelected
                            ? t.colors.primary
                            : t.colors.border,
                        },
                      ]}
                    >
                      <View style={[styles.thumbFrame, { backgroundColor: t.colors.muted }]}>
                        <Image source={{ uri: thumbUrl }} style={styles.thumbImg} resizeMode="contain" />
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{badge}</Text>
                        </View>
                      </View>

                      <Text style={{ color: TEXT, fontWeight: "800" }} numberOfLines={1}>
                        {item.category}
                      </Text>
                      <Text style={{ color: MUTED }} numberOfLines={1}>
                        {item.color}
                      </Text>

                      {status === "failed" && !!item.tryOnError ? (
                        <Text style={{ color: "#B00020", fontSize: 11, marginTop: 6 }} numberOfLines={2}>
                          {item.tryOnError}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <View style={{ height: 10 }} />
          </ScrollView>

          {/* ✅ Action bar: lifted above keyboard on Android */}
          <View
            style={[
              styles.actions,
              {
                paddingBottom: 12 + insets.bottom,
                borderTopColor: t.colors.border,
                backgroundColor: t.colors.background,
                marginBottom: androidLift,
              },
            ]}
          >
            <TouchableOpacity
              onPress={() => pickBasePhoto("library")}
              style={[styles.btn, { backgroundColor: t.colors.muted }]}
              disabled={saving}
            >
              <Text style={{ color: TEXT, fontWeight: "900" }}>
                {basePhotoUri ? "Change Photo" : "Pick Photo"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={clearAll}
              style={[styles.btn, { backgroundColor: t.colors.muted }]}
              disabled={saving || selectedIds.length === 0}
            >
              <Text style={{ color: TEXT, fontWeight: "900" }}>Clear</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={saveTryOn}
              style={[styles.btn, { backgroundColor: t.colors.primary }]}
              disabled={saving}
            >
              <Text style={{ color: "#fff", fontWeight: "900" }}>{saving ? "Saving…" : "Save"}</Text>
            </TouchableOpacity>
          </View>

          {(saving || generating) && (
            <View style={[styles.savingOverlay, { backgroundColor: "rgba(0,0,0,0.12)" }]}>
              <ActivityIndicator size="large" color={t.colors.primary} />
              <Text style={{ marginTop: 10, color: TEXT, fontWeight: "900" }}>
                {saving ? "Saving…" : genTotal ? `Generating ${genDone}/${genTotal}…` : "Working…"}
              </Text>
            </View>
          )}
        </KeyboardAvoidingView>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10 },

  genBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  canvasWrap: {
    height: 320,
    marginHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  pickPhotoWrap: {
    flex: 1,
    flexDirection: "row",
    padding: 12,
    gap: 12,
  },
  pickPhotoBtn: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 14,
  },
  activeBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  ctrlBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
  },
  nudgeRow: {
    marginTop: 10,
    marginHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center",
  },
  pillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
  },
  row: {
    marginTop: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 10,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    marginHorizontal: 6,
  },
  noteWrap: {
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  note: {
    paddingVertical: 8,
    fontSize: 14,
  },
  listHeader: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  filtersRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  search: {
    flexGrow: 1,
    flexBasis: 220,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  filterBtn: {
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  itemCard: {
    width: 140,
    borderRadius: 14,
    borderWidth: 2,
    padding: 10,
    marginRight: 12,
  },

  thumbFrame: {
    width: "100%",
    height: 84,
    borderRadius: 12,
    marginBottom: 8,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  thumbImg: {
    width: "100%",
    height: "100%",
  },

  badge: {
    position: "absolute",
    right: 6,
    top: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  badgeText: { color: "#fff", fontWeight: "900", fontSize: 11 },

  actions: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  btn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  savingOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
