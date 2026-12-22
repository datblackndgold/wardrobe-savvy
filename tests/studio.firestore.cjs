const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { initializeTestEnvironment, assertSucceeds, assertFails } = require("@firebase/rules-unit-testing");
const firestore = require("firebase/firestore");
const { doc, getDoc, getDocs, setDoc, updateDoc, collection, Timestamp } = firestore;
const loadTs = require("./load-ts.cjs");

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run inside the Firestore emulator; see README.md.");
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(":");
let environment, db, store;
test.before(async () => {
  environment = await initializeTestEnvironment({ projectId: "demo-wardrobe-savvy", firestore: {
    host, port: Number(port), rules: fs.readFileSync(path.join(__dirname, "../firestore.rules"), "utf8"),
  } });
  db = environment.authenticatedContext("owner").firestore();
  store = loadTs("src/features/studio/store.ts", {
    "../../firebase.ts": { auth: { currentUser: { uid: "owner" } }, db, storage: {} }, "firebase/firestore": firestore,
  });
});
test.beforeEach(async () => { await environment.clearFirestore(); });
test.after(async () => { await environment?.cleanup(); });
async function seedItem(id) {
  await setDoc(doc(db, "users", "owner", "wardrobeItems", id), {
    id, uid: "owner", category: "shirt", color: "Navy", imageUrl: "https://example.test/shirt.jpg",
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(), schemaVersion: 2,
  });
}
const wear = (itemIds, slot = "day") => ({ dateKey: "2026-01-01", slot, itemIds, note: "An outfit I wore" });
const read = async (name, id) => (await getDoc(doc(db, "users", "owner", name, id))).data();

test("actual add-item payload accepts pending photos and nullable AI fields", async () => {
  await assertSucceeds(setDoc(doc(db, "users", "owner", "wardrobeItems", "pending"), {
    id: "pending", uid: "owner", imageUrl: null, category: "shirt", color: "Navy", colorHex: null,
    imageHash: "", confidence: null, aiRawColor: "navy", aiRawCategory: "shirt", imageMode: "photo",
    imageOrigin: "library", productImageUrl: null, tryOnPngUrl: null, tryOnStatus: "none", tryOnError: null,
    schemaVersion: 2, createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
  }));
  await assertSucceeds(updateDoc(doc(db, "users", "owner", "wardrobeItems", "pending"), { imageUrl: "https://example.test/photo.jpg" }));
});

test("rich wardrobe metadata stays editable and can participate in wear transactions", async () => {
  await setDoc(doc(db, "users", "owner", "wardrobeItems", "rich"), {
    id: "rich", uid: "owner", imageUrl: "https://example.test/rich.jpg", category: "shirt", color: "Navy", colorHex: "#000080",
    imageHash: "abcd", confidence: 0.8, aiRawColor: "navy", aiRawCategory: "shirt", imageMode: "photo", imageOrigin: "library",
    productImageUrl: null, tryOnPngUrl: null, tryOnStatus: "none", tryOnError: null, schemaVersion: 2,
    brand: "Example", size: "M", material: "Cotton", notes: "A favorite", tags: ["work"], season: "all",
    status: "active", careStatus: "clean", isFavorite: true, wearCount: 0, timesWorn: 0, lastWornAt: null,
    weight: "light", waterproof: false, insulated: false, breathability: "high", formality: "casual", pattern: "solid", fit: "regular", vector: [1, 0],
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
  });
  await store.updateItemDetails("rich", { notes: "Updated", careStatus: "laundry" });
  await store.saveWearEntry(wear(["rich"]));
  assert.equal((await read("wardrobeItems", "rich")).wearCount, 1);
});

test("repeated and concurrent wear saves count a piece once per day", async () => {
  await seedItem("shirt");
  await Promise.all([store.saveWearEntry(wear(["shirt"])), store.saveWearEntry(wear(["shirt"]))]);
  assert.equal((await read("wardrobeItems", "shirt")).wearCount, 1);
  assert.equal((await getDocs(collection(db, "users", "owner", "usageLogs"))).size, 1);
  assert.equal((await getDocs(collection(db, "users", "owner", "wearDiary"))).size, 1);
});

test("two outfits share daily usage and removing one preserves the other", async () => {
  await seedItem("shirt");
  await store.saveWearEntry(wear(["shirt"]));
  await store.saveWearEntry(wear(["shirt"], "evening"));
  assert.equal((await read("wardrobeItems", "shirt")).wearCount, 1);
  await store.saveWearEntry(wear([], "day"), true);
  assert.equal((await read("wardrobeItems", "shirt")).wearCount, 1);
  await store.saveWearEntry(wear([], "evening"), true);
  assert.equal((await read("wardrobeItems", "shirt")).wearCount, 0);
  assert.equal((await getDocs(collection(db, "users", "owner", "usageLogs"))).size, 0);
});

test("editing an outfit adjusts old and new pieces without double counting", async () => {
  await seedItem("a"); await seedItem("b");
  await store.saveWearEntry(wear(["a"]));
  await store.saveWearEntry(wear(["a"], "evening"));
  await store.saveWearEntry(wear(["b"]));
  assert.equal((await read("wardrobeItems", "a")).wearCount, 1);
  assert.equal((await read("wardrobeItems", "b")).wearCount, 1);
  await store.saveWearEntry(wear([], "evening"), true);
  assert.equal((await read("wardrobeItems", "a")).wearCount, 0);
});

test("a missing wardrobe item rolls back the entire diary transaction", async () => {
  await seedItem("a");
  await store.saveWearEntry(wear(["a"]));
  await assert.rejects(store.saveWearEntry(wear(["a", "missing"])), /removed/);
  assert.deepEqual((await read("wearDiary", "2026-01-01_day")).itemIds, ["a"]);
  assert.equal((await read("wardrobeItems", "a")).wearCount, 1);
});

test("care and metadata updates work, while invalid states and foreign owners are refused", async () => {
  await seedItem("a");
  await store.updateItemDetails("a", { careStatus: "laundry", brand: "Example", status: "active" });
  assert.equal((await read("wardrobeItems", "a")).careStatus, "laundry");
  await assertFails(updateDoc(doc(db, "users", "owner", "wardrobeItems", "a"), { careStatus: "unknown" }));
  const other = environment.authenticatedContext("other").firestore();
  await assertFails(getDoc(doc(other, "users", "owner", "wardrobeItems", "a")));
  await assertFails(updateDoc(doc(other, "users", "owner", "wardrobeItems", "a"), { brand: "Changed" }));
});

test("packing state survives collection edits and cannot contain unselected items", async () => {
  await seedItem("a");
  const input = { name: "Trip", kind: "trip", itemIds: ["a"], destination: "Lisbon", startDate: "2026-12-25", days: 7, climate: "mild" };
  const id = await store.saveCollection(input);
  await store.togglePacked(id, "a", true);
  await store.togglePacked(id, "Chargers", true, true);
  await store.saveCollection({ ...input, id, name: "Holiday" });
  assert.deepEqual((await read("styleCollections", id)).packedItemIds, ["a"]);
  assert.deepEqual((await read("styleCollections", id)).packedExtras, ["Chargers"]);
  await assert.rejects(store.togglePacked(id, "not-selected", true));
});

test("wishlist validates prices and keeps records private", async () => {
  await store.saveWish({ name: "Navy top", category: "shirt", color: "Navy", priceCents: 2500, currency: "USD", expectedWears: 25 });
  const snapshot = await getDocs(collection(db, "users", "owner", "wishlist"));
  assert.equal(snapshot.size, 1);
  const id = snapshot.docs[0].id;
  await assertFails(updateDoc(doc(db, "users", "owner", "wishlist", id), { priceCents: -100 }));
  await assertFails(updateDoc(doc(db, "users", "owner", "wishlist", id), { url: "javascript:alert(1)" }));
  const other = environment.authenticatedContext("other").firestore();
  await assertFails(getDocs(collection(other, "users", "owner", "wishlist")));
});

test("calendar and try-on records are writable only by their owner", async () => {
  const now = Timestamp.now();
  const items = [{ id: "a", category: "shirt", color: "Navy", imageUrl: "https://example.test/a.jpg" }];
  await assertSucceeds(setDoc(doc(db, "users", "owner", "outfitCalendar", "calendar"), {
    uid: "owner", dateKey: "2026-12-25", startAt: now, mood: null, note: null, items,
    tryOnCompositeUrl: null, notificationId: null, reminderMinutes: null, createdAt: now,
  }));
  await assertSucceeds(setDoc(doc(db, "users", "owner", "tryOns", "tryon"), {
    uid: "owner", mood: null, note: null, items, basePhotoUrl: "https://example.test/base.jpg", compositeUrl: null,
    createdAt: now, platform: "android", schemaVersion: 2,
  }));
  const other = environment.authenticatedContext("other").firestore();
  for (const [collectionName, id] of [["outfitCalendar", "calendar"], ["tryOns", "tryon"]]) {
    await assertFails(getDoc(doc(other, "users", "owner", collectionName, id)));
  }
});

test("clients cannot add XP or write server-owned statistics", async () => {
  await setDoc(doc(db, "users", "owner"), { displayName: "Owner" });
  await assertFails(updateDoc(doc(db, "users", "owner"), { xp: 1000 }));
  await assertFails(setDoc(doc(db, "users", "owner", "stats", "counters"), { xp: 1000 }));
});
