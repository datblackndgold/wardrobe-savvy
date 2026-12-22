const test = require("node:test");
const assert = require("node:assert/strict");
const loadTs = require("./load-ts.cjs");
const model = loadTs("src/features/studio/model.ts");
const dates = loadTs("src/utils/dateKey.ts");
const item = (id, category = "shirt", extra = {}) => ({ id, category, color: "Navy", imageUrl: `${id}.jpg`, ...extra });

test("local calendar keys do not roll an evening outfit into the next UTC day", () => {
  const previous = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.equal(dates.localDateKey(new Date("2026-12-22T02:30:00Z")), "2026-12-21");
    assert.equal(dates.shiftDateKey("2026-03-07", 2), "2026-03-09");
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});
test("invalid calendar days and non-leap February dates are rejected", () => {
  assert.throws(() => dates.dateFromKey("2026-02-30"));
  assert.throws(() => dates.dateFromKey("2026-02-29"));
  assert.equal(dates.localDateKey(dates.dateFromKey("2024-02-29")), "2024-02-29");
});
test("wear logs deduplicate IDs and reject future dates, invalid slots and unsafe IDs", () => {
  assert.deepEqual(model.validateWear("2026-12-01", "day", ["a", "a"], "2026-12-02").itemIds, ["a"]);
  assert.throws(() => model.validateWear("2026-12-03", "day", ["a"], "2026-12-02"), /future/);
  assert.throws(() => model.validateWear("2026-12-01", "night", ["a"]));
  assert.throws(() => model.validateWear("2026-12-01", "day", ["other/item"]));
});
test("usage counts an item once per day and ignores future logs", () => {
  const usage = model.itemUsage(item("a"), [
    { id: "1", itemId: "a", dateKey: "2026-12-01" }, { id: "2", itemId: "a", dateKey: "2026-12-01" },
    { id: "3", itemId: "a", dateKey: "2026-12-03" }, { id: "4", itemId: "b", dateKey: "2026-12-02" },
  ], "2026-12-02");
  assert.equal(usage.wears, 1);
  assert.equal(usage.lastWorn, "2026-12-01");
});
test("legacy wear counters and serialized timestamps remain usable offline", () => {
  assert.equal(model.itemUsage(item("a", "shirt", { wearCount: 8 }), [], "2026-12-02").wears, 8);
  assert.equal(model.timestampMillis({ seconds: 100 }), 100000);
});
test("dashboard never invents wear activity and keeps spending currencies separate", () => {
  const metrics = model.wardrobeMetrics([item("a"), item("b", "pants", { careStatus: "laundry" })], [], [
    { id: "usd", priceCents: 1000, currency: "USD" }, { id: "eur", priceCents: 2000, currency: "EUR" },
  ], "2026-12-02");
  assert.equal(metrics.loggedDays, 0); assert.equal(metrics.rotation, 0); assert.equal(metrics.neverWorn, 2);
  assert.equal(metrics.available, 1); assert.equal(metrics.laundry, 1);
  assert.deepEqual(metrics.totals, { USD: 1000, EUR: 2000 });
});
test("purchase lookup uses the latest associated purchase and never another item's price", () => {
  const purchase = model.purchaseForItem("a", [
    { id: "1", itemId: "a", priceCents: 100, purchasedAt: { seconds: 100 } },
    { id: "2", itemId: "b", priceCents: 900, purchasedAt: { seconds: 300 } },
    { id: "3", itemId: "a", priceCents: 200, purchasedAt: { seconds: 200 } },
  ]);
  assert.equal(purchase.id, "3");
});
test("price parsing is exact to cents and rejects malformed or negative prices", () => {
  assert.equal(model.parsePrice("12.30"), 1230); assert.equal(model.parsePrice("0.01"), 1);
  for (const value of ["", "-1", "NaN", "1e3", "1.234", "9999999"]) assert.throws(() => model.parsePrice(value));
});
test("packing excludes laundry, repair and archived pieces", () => {
  const plan = model.packingPlan([item("top"), item("bottom", "jeans"), item("shoes", "shoes"),
    item("dirty", "shirt", { careStatus: "laundry" }), item("repair", "shoes", { careStatus: "repair" }),
    item("archive", "shirt", { status: "archived" })], 2, "mild");
  assert.deepEqual(plan.itemIds.sort(), ["bottom", "shoes", "top"]);
});
test("packing reports actual wardrobe gaps and validates trip duration", () => {
  const plan = model.packingPlan([item("top")], 7, "cold");
  assert(plan.gaps.some((gap) => gap.includes("bottoms")));
  assert(plan.gaps.some((gap) => gap.includes("outerwear")));
  for (const days of [0, -1, 61, 1.5, NaN]) assert.throws(() => model.packingPlan([], days, "mild"));
});
test("laundry access changes packing quantities without adding nonexistent clothing", () => {
  const without = model.packingPlan([], 20, "warm", false);
  const withLaundry = model.packingPlan([], 20, "warm", true);
  assert.equal(without.essentials.find((entry) => entry.label === "Socks").quantity, 21);
  assert.equal(withLaundry.essentials.find((entry) => entry.label === "Socks").quantity, 5);
  assert.deepEqual(withLaundry.itemIds, []);
});
test("one-piece packing uses dresses instead of inventing separates", () => {
  const plan = model.packingPlan([item("dress", "dress"), item("shoe", "shoes"), item("shirt")], 1, "warm", false, true);
  assert(plan.itemIds.includes("dress")); assert(!plan.itemIds.includes("shirt"));
});
test("wishlist comparisons find owned duplicates and build combinations using available clothing", () => {
  const fit = model.wishlistFit({ id: "wish", category: "TEE", color: "Navy" }, [
    item("owned", "t-shirt"), item("bottom", "pants"), item("shoe", "shoes"), item("dirty", "pants", { careStatus: "laundry" }),
  ]);
  assert.deepEqual(fit.duplicates.map((entry) => entry.id), ["owned"]);
  assert(fit.combinations.length);
  assert(fit.combinations.every((outfit) => outfit.some((piece) => piece.id === "wishlist-wish") && !outfit.some((piece) => piece.id === "dirty")));
});
test("style briefs apply grounded occasion and weather preferences", () => {
  const brief = model.parseStyleBrief("Business meeting on a rainy day");
  assert.equal(brief.occasion, "Business"); assert.equal(brief.weather, "rainy");
  assert.equal(model.parseStyleBrief("x".repeat(600)).brief.length, 500);
});
test("CSV exports preserve quotes and prevent spreadsheet formula execution", () => {
  assert.equal(model.csvCell("=IMPORTXML(\"url\")"), '"\'=IMPORTXML(""url"")"');
  assert.equal(model.csvCell("  +cmd"), "'  +cmd");
  assert.equal(model.csvCell("shirt, navy"), '"shirt, navy"');
  const csv = model.wardrobeCsv([item("a", "shirt", { brand: "=1+1" })], [], []);
  assert(csv.includes("'=1+1")); assert(csv.includes("costPerWearCents"));
});
test("outfit matching excludes unavailable items and includes the applied brief", async () => {
  const calls = [];
  const { suggestOutfits } = loadTs("src/utils/matching.ts", { "./openai.ts": { embedText: async (text) => { calls.push(text); return [1, 0]; } } });
  const outfits = await suggestOutfits([item("top"), item("bottom", "pants"), item("dirty", "shirt", { careStatus: "laundry" }),
    item("archive", "shirt", { status: "archived" })], "", "", undefined, undefined, [], { styleBrief: "navy office look" });
  assert(outfits.length); assert(!outfits.flat().some((piece) => ["dirty", "archive"].includes(piece.id)));
  assert(calls.some((text) => text.includes("navy office look")));
});

function importHarness({ failUpload = false, lostWrite = false } = {}) {
  let saved = false, uploads = 0, deletes = 0;
  const { saveImportedPhoto } = loadTs("src/features/studio/store.ts", {
    "../../firebase.ts": { auth: { currentUser: { uid: "owner" } }, db: {}, storage: {} },
    "firebase/firestore": {
      doc: (_, ...parts) => ({ path: parts.join("/") }), getDocFromServer: async () => ({ exists: () => saved }),
      serverTimestamp: () => "server-time", setDoc: async () => { saved = true; if (lostWrite) throw new Error("response lost"); },
    },
    "firebase/storage": {
      ref: (_, path) => ({ path }), uploadBytes: async () => { uploads++; if (failUpload) throw new Error("upload failed"); },
      getDownloadURL: async () => "https://example.test/photo.jpg", deleteObject: async () => { deletes++; },
    },
  });
  return { save: () => saveImportedPhoto("stable-id", "data:image/jpeg;base64,YQ==", "shirt", "Navy"),
    counts: () => ({ uploads, deletes }) };
}
test("retrying a completed photo import does not upload or create a duplicate", async () => {
  const h = importHarness();
  assert.equal(await h.save(), "stable-id"); assert.equal(await h.save(), "stable-id");
  assert.deepEqual(h.counts(), { uploads: 1, deletes: 0 });
});
test("a confirmed failed photo upload cleans up its private storage object", async () => {
  const h = importHarness({ failUpload: true });
  await assert.rejects(h.save(), /upload failed/);
  assert.deepEqual(h.counts(), { uploads: 1, deletes: 1 });
});
test("a lost import write response is confirmed before photos can be deleted", async () => {
  const h = importHarness({ lostWrite: true });
  assert.equal(await h.save(), "stable-id");
  assert.deepEqual(h.counts(), { uploads: 1, deletes: 0 });
});
