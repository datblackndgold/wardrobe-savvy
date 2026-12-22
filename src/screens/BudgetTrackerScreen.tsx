// src/screens/BudgetTrackerScreen.tsx
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Share,
  Alert,
  TextInput,
  Modal,
  ActionSheetIOS,
  Vibration,
  KeyboardAvoidingView,
  Keyboard,
  TouchableWithoutFeedback,
  ScrollView,
} from "react-native";
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  Timestamp,
  addDoc,
  serverTimestamp,
  updateDoc,
  deleteDoc,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "../firebase";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type PurchaseDoc = {
  id?: string;
  itemId: string;
  itemRefPath: string;
  priceCents: number;
  currency: string;
  store?: string;
  purchaseDate: Timestamp;
  notes?: string;
  category?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};

type ItemDoc = {
  id?: string;
  name?: string;
  category?: string;
  color?: string;
  imageUrl?: string;
  wearCount?: number;
};

type ProfileDoc = {
  preferredCurrency?: string;
  fx?: Record<string, number>;
};

const INPUT_PLACEHOLDER = "#9aa0a6";
const INPUT_SELECTION = "#2f6fed";

function startOfMonth(d: Date) {
  const x = new Date(d);
  x.setDate(1);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfMonth(d: Date) {
  const x = new Date(d);
  x.setMonth(x.getMonth() + 1, 1);
  x.setHours(0, 0, 0, 0);
  x.setMilliseconds(-1);
  return x;
}
function fmtMoney(cents: number, currency = "USD") {
  const dollars = (cents ?? 0) / 100;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(dollars);
  } catch {
    return `${currency} ${dollars.toFixed(2)}`;
  }
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}
function toISODate(ts?: Timestamp) {
  return ts?.toDate().toISOString().slice(0, 10) ?? new Date().toISOString().slice(0, 10);
}

// Basic notify helper
function notify(msg: string) {
  if (Platform.OS === "android") {
    // @ts-ignore dynamic import only on Android
    import("react-native").then(({ ToastAndroid }) => {
      // @ts-ignore
      ToastAndroid.show(msg, ToastAndroid.SHORT);
    });
  } else {
    Alert.alert("Notice", msg);
  }
}

import { useStudio } from "../features/studio/StudioProvider.tsx";
import { itemUsage } from "../features/studio/model.ts";

export default function BudgetTrackerScreen() {
  const studio = useStudio();
  const wearsById = useMemo(() => new Map(studio.items.map((item) => [item.id, itemUsage(item, studio.usageLogs).wears])), [studio.items, studio.usageLogs]);
  const uid = auth.currentUser?.uid;
  const insets = useSafeAreaInsets();

  const [monthAnchor, setMonthAnchor] = useState<Date>(startOfMonth(new Date()));
  const [loading, setLoading] = useState(true);
  const [purchases, setPurchases] = useState<PurchaseDoc[]>([]);
  const [itemsCache, setItemsCache] = useState<Record<string, ItemDoc>>({});

  // Settings
  const [prefCurrency, setPrefCurrency] = useState<string>("USD");
  const [fxMap, setFxMap] = useState<Record<string, number>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Quick Add modal
  const [addingQuick, setAddingQuick] = useState(false);
  const [quick, setQuick] = useState<{
    price: string;
    store: string;
    notes: string;
    dateISO: string;
    itemId: string;
    currency: string;
  }>({
    price: "",
    store: "",
    notes: "",
    dateISO: new Date().toISOString().slice(0, 10),
    itemId: "",
    currency: "USD",
  });

  // Edit modal
  const [editing, setEditing] = useState<{
    open: boolean;
    id?: string;
    price: string;
    store: string;
    notes: string;
    dateISO: string;
    itemId: string;
    currency: string;
  }>({
    open: false,
    id: undefined,
    price: "",
    store: "",
    notes: "",
    dateISO: new Date().toISOString().slice(0, 10),
    itemId: "",
    currency: "USD",
  });

  // Load purchases for the month
  useEffect(() => {
    if (!uid) return;
    const start = startOfMonth(monthAnchor);
    const end = endOfMonth(monthAnchor);

    const col = collection(db, "users", uid, "purchases");
    const q = query(
      col,
      where("purchaseDate", ">=", Timestamp.fromDate(start)),
      where("purchaseDate", "<=", Timestamp.fromDate(end)),
      orderBy("purchaseDate", "desc")
    );

    setLoading(true);
    const unsub = onSnapshot(q, async (snap) => {
      const rows: PurchaseDoc[] = [];
      snap.forEach((d) => rows.push({ id: d.id, ...(d.data() as PurchaseDoc) }));
      setPurchases(rows);
      setLoading(false);

      const nextCache: Record<string, ItemDoc> = {};
      await Promise.all(
        rows.map(async (p) => {
          if (!p.itemId) return;
          if (nextCache[p.itemId]) return;
          try {
            const refPath =
              p.itemRefPath && p.itemRefPath.length > 0
                ? p.itemRefPath
                : `users/${uid}/wardrobeItems/${p.itemId}`;
            const itemSnap = await getDoc(doc(db, refPath));
            if (itemSnap.exists()) {
              nextCache[p.itemId] = { id: itemSnap.id, ...(itemSnap.data() as ItemDoc) };
            }
          } catch {}
        })
      );
      setItemsCache((prev) => ({ ...prev, ...nextCache }));
    });

    return () => unsub();
  }, [uid, monthAnchor]);

  // Load preferred currency + fx
  useEffect(() => {
    if (!uid) return;
    (async () => {
      try {
        const userRef = doc(db, "users", uid);
        const snap = await getDoc(userRef);
        const prof = (snap.exists() ? (snap.data() as ProfileDoc) : {}) || {};
        if (prof.preferredCurrency) setPrefCurrency(String(prof.preferredCurrency).toUpperCase());
        if (prof.fx && typeof prof.fx === "object") {
          const upper: Record<string, number> = {};
          Object.keys(prof.fx).forEach((k) => (upper[k.toUpperCase()] = Number((prof.fx as any)[k]) || 0));
          setFxMap(upper);
        }
      } catch {}
    })();
  }, [uid]);

  const monthLabel = useMemo(
    () => monthAnchor.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
    [monthAnchor]
  );

  const totalsByCurrency = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of purchases) {
      const cur = (p.currency || "USD").toUpperCase();
      map[cur] = (map[cur] || 0) + (p.priceCents || 0);
    }
    return map;
  }, [purchases]);

  const currencyKeys = useMemo(() => Object.keys(totalsByCurrency), [totalsByCurrency]);

  const byCategoryByCurrency = useMemo(() => {
    const curMap: Record<string, Record<string, number>> = {};
    purchases.forEach((p) => {
      const cur = (p.currency || "USD").toUpperCase();
      const cat = (p.category || "Uncategorized").trim();
      if (!curMap[cur]) curMap[cur] = {};
      curMap[cur][cat] = (curMap[cur][cat] || 0) + (p.priceCents || 0);
    });

    const out: Record<string, { pairs: Array<[string, number]>; maxVal: number }> = {};
    Object.entries(curMap).forEach(([cur, catMap]) => {
      const pairs = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
      const maxVal = pairs.length ? pairs[0][1] : 1;
      out[cur] = { pairs, maxVal };
    });
    return out;
  }, [purchases]);

  const convertedTotal = useMemo(() => {
    const pref = (prefCurrency || "USD").toUpperCase();
    let sum = 0;
    const missing: string[] = [];

    for (const [cur, cents] of Object.entries(totalsByCurrency)) {
      if (cur === pref) {
        sum += cents;
        continue;
      }
      const rate = fxMap[cur.toUpperCase()];
      if (typeof rate === "number" && isFinite(rate) && rate > 0) {
        sum += Math.round(cents * rate);
      } else {
        if (!missing.includes(cur)) missing.push(cur);
      }
    }
    return { sum, missing, pref };
  }, [totalsByCurrency, fxMap, prefCurrency]);

  async function exportCsvForMonth() {
    try {
      const rows = [["Date", "Item ID", "Category", "Store", "Price", "Currency", "Notes"]];
      purchases
        .slice()
        .sort((a, b) => (a.purchaseDate?.toMillis() || 0) - (b.purchaseDate?.toMillis() || 0))
        .forEach((p) => {
          const date = p.purchaseDate?.toDate().toISOString().slice(0, 10) || "";
          const price = (p.priceCents || 0) / 100;
          rows.push([
            date,
            p.itemId || "",
            p.category || "",
            p.store || "",
            price.toFixed(2),
            (p.currency || "USD").toUpperCase(),
            (p.notes || "").replace(/\n/g, " "),
          ]);
        });

      const csv = rows
        .map((r) =>
          r
            .map((cell) => {
              const s = String(cell ?? "");
              return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
            })
            .join(",")
        )
        .join("\n");

      const baseDir =
        (FileSystem as any).documentDirectory ??
        (FileSystem as any).cacheDirectory ??
        (FileSystem as any).temporaryDirectory ??
        null;

      if (typeof baseDir !== "string") {
        throw new Error("No writable directory available for CSV export on this platform.");
      }

      const safeName = monthLabel.replace(/\s/g, "-").toLowerCase();
      const filePath = `${baseDir}budget-${safeName}.csv`;

      await FileSystem.writeAsStringAsync(filePath, csv);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(filePath);
      } else {
        await Share.share({
          message: `Budget CSV for ${monthLabel}\n${filePath}`,
          url: filePath,
        });
      }
    } catch (e: any) {
      Alert.alert("Export failed", e?.message ?? String(e));
    }
  }

  function shiftMonth(delta: number) {
    const d = new Date(monthAnchor);
    d.setMonth(d.getMonth() + delta);
    setMonthAnchor(startOfMonth(d));
  }

  function cpwFor(p: PurchaseDoc): string {
    const item = itemsCache[p.itemId || ""];
    const wears = wearsById.get(p.itemId || "") ?? item?.wearCount ?? undefined;
    if (!wears || wears <= 0) return "—";
    const cpw = (p.priceCents || 0) / wears;
    return fmtMoney(Math.round(cpw), (p.currency || "USD").toUpperCase());
  }

  async function addQuickPurchase() {
    try {
      if (!uid) return;
      const cents = Math.round(parseFloat(quick.price) * 100);
      if (!isFinite(cents) || cents <= 0) {
        notify("Enter a valid price (e.g., 24.99)");
        return;
      }
      if (!quick.itemId) {
        notify("Enter an item ID (from your wardrobe item doc)");
        return;
      }

      const refPath = `users/${uid}/wardrobeItems/${quick.itemId}`;
      let category = "";
      try {
        const snap = await getDoc(doc(db, refPath));
        if (snap.exists()) category = (snap.data() as ItemDoc).category || "";
      } catch {}

      await addDoc(collection(db, "users", uid, "purchases"), {
        itemId: quick.itemId,
        itemRefPath: refPath,
        priceCents: cents,
        currency: (quick.currency || "USD").toUpperCase(),
        store: quick.store || "",
        notes: quick.notes || "",
        purchaseDate: Timestamp.fromDate(new Date(`${quick.dateISO}T00:00:00`)),
        category,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setAddingQuick(false);
      setQuick({
        price: "",
        store: "",
        notes: "",
        dateISO: new Date().toISOString().slice(0, 10),
        itemId: "",
        currency: "USD",
      });
      notify("Purchase saved");
    } catch (e: any) {
      Alert.alert("Could not save", e?.message ?? String(e));
    }
  }

  function openRowActions(p: PurchaseDoc) {
    try {
      Vibration.vibrate(10);
    } catch {}
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ["Cancel", "Edit", "Delete"],
          cancelButtonIndex: 0,
          destructiveButtonIndex: 2,
        },
        (index) => {
          if (index === 1) openEdit(p);
          if (index === 2) confirmDelete(p);
        }
      );
    } else {
      Alert.alert("Purchase", "Choose an action", [
        { text: "Edit", onPress: () => openEdit(p) },
        { text: "Delete", style: "destructive", onPress: () => confirmDelete(p) },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  }

  function openEdit(p: PurchaseDoc) {
    setEditing({
      open: true,
      id: p.id,
      price: ((p.priceCents || 0) / 100).toFixed(2),
      store: p.store || "",
      notes: p.notes || "",
      dateISO: toISODate(p.purchaseDate),
      itemId: p.itemId || "",
      currency: (p.currency || "USD").toUpperCase(),
    });
  }

  async function confirmDelete(p: PurchaseDoc) {
    if (!uid || !p.id) return;
    Alert.alert("Delete purchase", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteDoc(doc(db, "users", uid, "purchases", p.id!));
            notify("Purchase deleted");
          } catch (e: any) {
            Alert.alert("Delete failed", e?.message ?? String(e));
          }
        },
      },
    ]);
  }

  async function saveEdit() {
    try {
      if (!uid || !editing.id) return;
      const cents = Math.round(parseFloat(editing.price) * 100);
      if (!isFinite(cents) || cents < 0) {
        notify("Enter a valid price (e.g., 24.99)");
        return;
      }
      await updateDoc(doc(db, "users", uid, "purchases", editing.id), {
        priceCents: cents,
        currency: (editing.currency || "USD").toUpperCase(),
        store: editing.store || "",
        notes: editing.notes || "",
        purchaseDate: Timestamp.fromDate(new Date(`${editing.dateISO}T00:00:00`)),
        updatedAt: serverTimestamp(),
      });
      setEditing((s) => ({ ...s, open: false }));
      notify("Updated");
    } catch (e: any) {
      Alert.alert("Update failed", e?.message ?? String(e));
    }
  }

  const presentCurrenciesNeedingRate = useMemo(() => {
    const pref = (prefCurrency || "USD").toUpperCase();
    return currencyKeys.filter((c) => c !== pref);
  }, [currencyKeys, prefCurrency]);

  async function saveCurrencySettings() {
    try {
      if (!uid) return;
      const pref = (prefCurrency || "USD").toUpperCase();

      const cleaned: Record<string, number> = {};
      Object.entries(fxMap).forEach(([k, v]) => {
        const key = k.toUpperCase();
        const val = Number(v);
        if (key !== pref && isFinite(val) && val > 0) cleaned[key] = val;
      });

      await setDoc(
        doc(db, "users", uid),
        { preferredCurrency: pref, fx: cleaned },
        { merge: true }
      );
      setFxMap(cleaned);
      setPrefCurrency(pref);
      setSettingsOpen(false);
      notify("Currency settings saved");
    } catch (e: any) {
      Alert.alert("Save failed", e?.message ?? String(e));
    }
  }

  if (!uid) {
    return (
      <View style={styles.center}>
        <Text style={styles.h2}>Please sign in</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => shiftMonth(-1)} style={styles.navBtn}>
          <Text style={styles.navTxt}>◀︎</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{monthLabel}</Text>
        <TouchableOpacity onPress={() => shiftMonth(+1)} style={styles.navBtn}>
          <Text style={styles.navTxt}>▶︎</Text>
        </TouchableOpacity>
      </View>

      {/* Totals */}
      <View style={styles.totalCard}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={styles.totalLabel}>Total Spend</Text>
          <TouchableOpacity onPress={() => setSettingsOpen(true)}>
            <Text style={[styles.totalLabel, { textDecorationLine: "underline" }]}>
              Currency Settings
            </Text>
          </TouchableOpacity>
        </View>

        {currencyKeys.length === 0 && <Text style={styles.muted}>No purchases this month.</Text>}

        {currencyKeys.map((cur) => (
          <Text key={cur} style={styles.totalValue}>
            {fmtMoney(totalsByCurrency[cur], cur)}
          </Text>
        ))}

        {currencyKeys.length > 0 && (
          <View style={{ marginTop: 8 }}>
            <Text style={[styles.totalValue, { fontSize: 18 }]}>
              ≈ {fmtMoney(convertedTotal.sum, convertedTotal.pref)}{" "}
              <Text style={{ color: "#aaa", fontWeight: "400" }}>
                (preferred: {convertedTotal.pref})
              </Text>
            </Text>
            {convertedTotal.missing.length > 0 && (
              <Text style={[styles.muted, { marginTop: 2 }]}>
                Missing rate(s): {convertedTotal.missing.join(", ")}
              </Text>
            )}
          </View>
        )}

        <View style={styles.totalActions}>
          <TouchableOpacity onPress={exportCsvForMonth} style={styles.actionBtn}>
            <Text style={styles.actionTxt}>Export CSV</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setAddingQuick(true)} style={[styles.actionBtn, { marginLeft: 8 }]}>
            <Text style={styles.actionTxt}>Quick Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Category bars */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Spend by Category</Text>

        {currencyKeys.length === 0 ? (
          <Text style={styles.muted}>No purchases this month.</Text>
        ) : (
          <View style={{ marginTop: 4 }}>
            {currencyKeys.map((cur) => {
              const { pairs = [], maxVal = 1 } = byCategoryByCurrency[cur] || { pairs: [], maxVal: 1 };
              return (
                <View key={cur} style={{ marginTop: 10 }}>
                  <Text style={[styles.muted, { marginBottom: 6 }]}>{cur}</Text>
                  {pairs.length === 0 ? (
                    <Text style={styles.muted}>No purchases.</Text>
                  ) : (
                    pairs.map(([cat, cents]) => {
                      const ratio = cents / (maxVal || 1);
                      const pct = clamp(Math.round(ratio * 100), 4, 100);
                      return (
                        <View key={`${cur}-${cat}`} style={{ marginBottom: 10 }}>
                          <View style={styles.catRow}>
                            <Text style={styles.catName} numberOfLines={1}>
                              {cat}
                            </Text>
                            <Text style={styles.catAmt}>{fmtMoney(cents, cur)}</Text>
                          </View>
                          <View style={styles.barTrack}>
                            <View style={[styles.barFill, { width: `${pct}%` }]} />
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Purchases list */}
      <View style={[styles.card, { flex: 1 }]}>
        <Text style={styles.cardTitle}>Purchases</Text>
        {loading ? (
          <ActivityIndicator style={{ marginTop: 16 }} />
        ) : (
          <FlatList
            data={purchases}
            keyExtractor={(p) => p.id!}
            contentContainerStyle={{ paddingTop: 8, paddingBottom: 24 }}
            renderItem={({ item }) => {
              const date = item.purchaseDate?.toDate();
              const itemLabel = itemsCache[item.itemId || ""]?.name || item.itemId || "Item";
              const cpw = cpwFor(item);
              return (
                <TouchableOpacity activeOpacity={0.8} onLongPress={() => openRowActions(item)}>
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {itemLabel}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {(item.category || "Uncategorized")} • {item.store || "Unknown"} • {date?.toLocaleDateString() || ""}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={2}>
                        {item.notes || ""}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={styles.rowAmt}>{fmtMoney(item.priceCents, (item.currency || "USD").toUpperCase())}</Text>
                      <Text style={styles.rowCpwLabel}>CPW</Text>
                      <Text style={styles.rowCpw}>{cpw}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>

      {/* Quick Add Modal */}
      <Modal
        visible={addingQuick}
        transparent
        animationType="slide"
        onRequestClose={() => setAddingQuick(false)}
        statusBarTranslucent
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.modalWrap}>
              <View style={[styles.modalCard, { maxHeight: "90%", paddingBottom: 12 + insets.bottom }]}>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
                  <Text style={styles.h2}>Add Purchase</Text>

                  <Text style={styles.label}>Item ID</Text>
                  <TextInput
                    placeholder="wardrobe item id"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    value={quick.itemId}
                    onChangeText={(t) => setQuick((s) => ({ ...s, itemId: t }))}
                    style={styles.input}
                    autoCapitalize="none"
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Price</Text>
                  <TextInput
                    placeholder="e.g., 24.99"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    keyboardType="decimal-pad"
                    value={quick.price}
                    onChangeText={(t) => setQuick((s) => ({ ...s, price: t }))}
                    style={styles.input}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Currency</Text>
                  <TextInput
                    placeholder="USD"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    autoCapitalize="characters"
                    value={quick.currency}
                    onChangeText={(t) => setQuick((s) => ({ ...s, currency: t.toUpperCase() }))}
                    style={styles.input}
                    maxLength={4}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Store</Text>
                  <TextInput
                    placeholder="e.g., Zara"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    value={quick.store}
                    onChangeText={(t) => setQuick((s) => ({ ...s, store: t }))}
                    style={styles.input}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Date</Text>
                  <TextInput
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    value={quick.dateISO}
                    onChangeText={(t) => setQuick((s) => ({ ...s, dateISO: t }))}
                    style={styles.input}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Notes</Text>
                  <TextInput
                    placeholder="optional"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    value={quick.notes}
                    onChangeText={(t) => setQuick((s) => ({ ...s, notes: t }))}
                    style={[styles.input, { height: 70, textAlignVertical: "top" }]}
                    multiline
                    returnKeyType="done"
                    onSubmitEditing={addQuickPurchase}
                  />

                  <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 12 }}>
                    <TouchableOpacity onPress={() => setAddingQuick(false)} style={[styles.actionBtn, { backgroundColor: "#999" }]}>
                      <Text style={styles.actionTxt}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={addQuickPurchase} style={[styles.actionBtn, { marginLeft: 8 }]}>
                      <Text style={styles.actionTxt}>Save</Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Modal */}
      <Modal
        visible={editing.open}
        transparent
        animationType="slide"
        onRequestClose={() => setEditing((s) => ({ ...s, open: false }))}
        statusBarTranslucent
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.modalWrap}>
              <View style={[styles.modalCard, { maxHeight: "90%", paddingBottom: 12 + insets.bottom }]}>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
                  <Text style={styles.h2}>Edit Purchase</Text>

                  <Text style={styles.label}>Item ID</Text>
                  <TextInput
                    value={editing.itemId}
                    editable={false}
                    style={[styles.input, styles.inputDisabled]}
                    selectionColor={INPUT_SELECTION}
                  />

                  <Text style={styles.label}>Price</Text>
                  <TextInput
                    placeholder="e.g., 24.99"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    keyboardType="decimal-pad"
                    value={editing.price}
                    onChangeText={(t) => setEditing((s) => ({ ...s, price: t }))}
                    style={styles.input}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Currency</Text>
                  <TextInput
                    placeholder="USD"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    autoCapitalize="characters"
                    value={editing.currency}
                    onChangeText={(t) => setEditing((s) => ({ ...s, currency: t.toUpperCase() }))}
                    style={styles.input}
                    maxLength={4}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Store</Text>
                  <TextInput
                    placeholder="e.g., Zara"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    value={editing.store}
                    onChangeText={(t) => setEditing((s) => ({ ...s, store: t }))}
                    style={styles.input}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Date</Text>
                  <TextInput
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    value={editing.dateISO}
                    onChangeText={(t) => setEditing((s) => ({ ...s, dateISO: t }))}
                    style={styles.input}
                    returnKeyType="next"
                  />

                  <Text style={styles.label}>Notes</Text>
                  <TextInput
                    placeholder="optional"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    value={editing.notes}
                    onChangeText={(t) => setEditing((s) => ({ ...s, notes: t }))}
                    style={[styles.input, { height: 70, textAlignVertical: "top" }]}
                    multiline
                    returnKeyType="done"
                    onSubmitEditing={saveEdit}
                  />

                  <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 12 }}>
                    <TouchableOpacity onPress={() => setEditing((s) => ({ ...s, open: false }))} style={[styles.actionBtn, { backgroundColor: "#999" }]}>
                      <Text style={styles.actionTxt}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={saveEdit} style={[styles.actionBtn, { marginLeft: 8 }]}>
                      <Text style={styles.actionTxt}>Save</Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>

      {/* Currency Settings */}
      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}
        statusBarTranslucent
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.modalWrap}>
              <View style={[styles.modalCard, { maxHeight: "90%", paddingBottom: 12 + insets.bottom }]}>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
                  <Text style={styles.h2}>Currency Settings</Text>

                  <Text style={styles.label}>Preferred Currency</Text>
                  <TextInput
                    placeholder="USD"
                    placeholderTextColor={INPUT_PLACEHOLDER}
                    selectionColor={INPUT_SELECTION}
                    autoCapitalize="characters"
                    value={prefCurrency}
                    onChangeText={(t) => setPrefCurrency(t.toUpperCase())}
                    style={styles.input}
                    maxLength={4}
                    returnKeyType="done"
                  />

                  <Text style={[styles.label, { marginTop: 6 }]}>
                    Rates to {prefCurrency || "USD"} (1 unit → preferred)
                  </Text>

                  {currencyKeys.filter((c) => c !== (prefCurrency || "USD").toUpperCase()).length === 0 ? (
                    <Text style={styles.muted}>No other currencies detected this month.</Text>
                  ) : (
                    currencyKeys
                      .filter((c) => c !== (prefCurrency || "USD").toUpperCase())
                      .map((cur) => (
                        <View key={cur} style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
                          <Text style={{ width: 56, fontWeight: "700" }}>{cur}</Text>
                          <TextInput
                            placeholder="e.g., 1.08"
                            placeholderTextColor={INPUT_PLACEHOLDER}
                            selectionColor={INPUT_SELECTION}
                            keyboardType="decimal-pad"
                            value={String(fxMap[cur] ?? "")}
                            onChangeText={(t) =>
                              setFxMap((m) => ({ ...m, [cur]: t === "" ? ("" as any) : Number(t) }))
                            }
                            style={[styles.input, { flex: 1 }]}
                            returnKeyType="done"
                          />
                        </View>
                      ))
                  )}

                  <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 8 }}>
                    <TouchableOpacity onPress={() => setSettingsOpen(false)} style={[styles.actionBtn, { backgroundColor: "#999" }]}>
                      <Text style={styles.actionTxt}>Close</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={saveCurrencySettings} style={[styles.actionBtn, { marginLeft: 8 }]}>
                      <Text style={styles.actionTxt}>Save</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={[styles.muted, { marginTop: 8 }]}>
                    Example: if 1 EUR ≈ 1.08 {prefCurrency}, enter 1.08 for EUR.
                  </Text>
                </ScrollView>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  navBtn: { padding: 8, borderRadius: 8, backgroundColor: "#efefef" },
  navTxt: { fontSize: 18 },
  headerTitle: { fontSize: 18, fontWeight: "700" },

  totalCard: { borderRadius: 14, padding: 14, backgroundColor: "#111", marginBottom: 12 },
  totalLabel: { color: "#aaa", fontSize: 12, marginBottom: 6 },
  totalValue: { color: "white", fontSize: 24, fontWeight: "800" },
  totalActions: { flexDirection: "row", marginTop: 10 },
  actionBtn: { backgroundColor: "#2f6fed", paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  actionTxt: { color: "white", fontWeight: "700" },

  card: { borderRadius: 14, padding: 14, backgroundColor: "#fff", marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: "#e6e6e6" },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  muted: { color: "#666", marginTop: 6 },

  catRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  catName: { fontSize: 14, color: "#222", flex: 1, marginRight: 8 },
  catAmt: { fontWeight: "700" },
  barTrack: { marginTop: 6, height: 10, backgroundColor: "#eee", borderRadius: 6, overflow: "hidden" },
  barFill: { height: 10, backgroundColor: "#2f6fed" },

  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#eee" },
  rowTitle: { fontWeight: "700" },
  rowSub: { color: "#666", fontSize: 12, marginTop: 2, maxWidth: 220 },
  rowAmt: { fontWeight: "800", fontSize: 16 },
  rowCpwLabel: { color: "#666", fontSize: 10, marginTop: 8 },
  rowCpw: { fontWeight: "700" },

  center: { flex: 1, alignItems: "center", justifyContent: "center" },

  h2: { fontSize: 18, fontWeight: "800", marginBottom: 8 },
  label: { fontSize: 12, color: "#444", marginTop: 8, marginBottom: 6 },

  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#ccc",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#fafafa",
    color: "#111",              // ✅ visible text color
  },
  inputDisabled: {
    backgroundColor: "#f1f1f1", // ✅ disabled bg
    color: "#555",              // ✅ disabled text color
  },

  modalWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.3)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: "white", padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
});
