const test = require("node:test");
const assert = require("node:assert/strict");
const loadTs = require("./load-ts.cjs");
const { normalizeWardrobeItem, filterWardrobe, wardrobeFilterFor } = loadTs("src/utils/wardrobeCatalog.ts");

test("legacy wardrobe data keeps metadata and uses the document ID", () => {
  const item = normalizeWardrobeItem("real-id", { id: "stale-id", category: " TEE ", color: " Navy ",
    downloadUrl: "photo.png", brand: "Nike", tags: ["gym"], timesWorn: 3 });
  assert.equal(item.id, "real-id");
  assert.equal(item.category, "t-shirt");
  assert.equal(item.imageUrl, "photo.png");
  assert.equal(item.timesWorn, 3);
  assert.equal(wardrobeFilterFor(item), "Tops");
});

test("missing labels are safe to display and uncategorized items remain discoverable", () => {
  const item = normalizeWardrobeItem("legacy", { category: null, color: 42 });
  assert.equal(item.category, "uncategorized");
  assert.equal(item.color, "Unspecified");
  assert.equal(wardrobeFilterFor(item), "Other");
});

test("multiword search combines color, category, brand and tags", () => {
  const items = [normalizeWardrobeItem("a", { category: "shirt", color: "Navy", brand: "Nike", tags: ["gym"] }),
    normalizeWardrobeItem("b", { category: "jeans", color: "Blue" })];
  assert.deepEqual(filterWardrobe(items, "NIKE navy gym", "Tops", "recent").map((i) => i.id), ["a"]);
  assert.deepEqual(filterWardrobe(items, "navy", "Bottoms", "recent"), []);
});

test("sorting handles timestamps and legacy items without mutating live data", () => {
  const items = [normalizeWardrobeItem("legacy", { category: "shirt", isFavorite: true }),
    normalizeWardrobeItem("old", { category: "jeans", createdAt: { toMillis: () => 100 } }),
    normalizeWardrobeItem("new", { category: "shoes", createdAt: new Date(200) })];
  assert.deepEqual(filterWardrobe(items, "", "All", "recent").map((i) => i.id), ["new", "old", "legacy"]);
  assert.equal(filterWardrobe(items, "", "All", "favorites")[0].id, "legacy");
  assert.deepEqual(items.map((i) => i.id), ["legacy", "old", "new"]);
});
