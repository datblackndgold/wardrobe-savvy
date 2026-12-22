const test = require("node:test");
const assert = require("node:assert/strict");
const loadTs = require("./load-ts.cjs");
const { buildOutfitCandidates, mapWithConcurrency } = loadTs("src/utils/outfitCandidates.ts");
const item = (id, category, extra = {}) => ({ id, category, color: "Navy", imageUrl: `${id}.jpg`, ...extra });
const closet = () => [item("top", "shirt"), item("bottom", "jeans"), item("shoe", "shoes")];
const engine = (embedText = async () => [1, 0, 0]) =>
  loadTs("src/utils/matching.ts", { "./openai.ts": { embedText } }).suggestOutfits;

test("optional coats and accessories never become mandatory", () => {
  const candidates = buildOutfitCandidates([...closet(), item("coat", "coat"), item("hat", "hat")]);
  assert(candidates.some((outfit) => outfit.length === 3));
  assert(candidates.some((outfit) => outfit.length === 5));
});

test("large closet candidate generation is bounded and honors late focused items", () => {
  const wardrobe = ["shirt", "jeans", "shoes", "coat", "hat"].flatMap((category) =>
    Array.from({ length: 80 }, (_, i) => item(`${category}-${i}`, category)));
  const candidates = buildOutfitCandidates(wardrobe, ["hat-79"], 128);
  assert(candidates.length > 0 && candidates.length <= 128);
  assert(candidates.every((outfit) => outfit.some((i) => i.id === "hat-79")));
  assert(candidates.every((outfit) => new Set(outfit.map((i) => i.id)).size === outfit.length));
});

test("worker pool limits concurrent requests and preserves result order", async () => {
  let active = 0, peak = 0;
  const results = await mapWithConcurrency(Array.from({ length: 30 }, (_, i) => i), 4, async (i) => {
    peak = Math.max(peak, ++active);
    await new Promise(setImmediate);
    active--;
    return i * 2;
  });
  assert.equal(peak, 4);
  assert.deepEqual(results, Array.from({ length: 30 }, (_, i) => i * 2));
});

test("focused outfit generation happens before the five-result cap", async () => {
  const wardrobe = [...Array.from({ length: 12 }, (_, i) => item(`top${i}`, "shirt")),
    item("bottom", "jeans"), item("shoe", "shoes")];
  const outfits = await engine()(wardrobe, "", "", undefined, undefined, [], { seedItemIds: ["top11"] });
  assert(outfits.length > 0);
  assert(outfits.every((outfit) => outfit.some((i) => i.id === "top11")));
});

test("dislikes and negative feedback cannot reappear through a fallback", async () => {
  const suggest = engine();
  assert.deepEqual(await suggest(closet(), "", "", undefined, undefined, [], { dislikes: ["top"] }), []);
  const history = [{ outfitIds: ["top", "bottom", "shoe"], date: "2020-01-01", liked: false }];
  assert.deepEqual(await suggest(closet(), "", "", undefined, undefined, history), []);
});

test("recently seen outfits do not bypass the exclusion when every candidate is excluded", async () => {
  const history = [{ outfitIds: ["top", "bottom", "shoe"], date: new Date().toISOString(), liked: true }];
  assert.deepEqual(await engine()(closet(), "", "", undefined, undefined, history), []);
});

test("incomplete outfits and malformed records fail safely without AI requests", async () => {
  let calls = 0;
  const suggest = engine(async () => { calls++; return [1, 0]; });
  const outfits = await suggest([item("b", "jeans"), item("s", "shoes"), { id: "bad", category: null }], "", "");
  assert.deepEqual(outfits, []);
  assert.equal(calls, 0);
});

test("category aliases work and scores remain finite in the zero-to-one range", async () => {
  const outfits = await engine()([item("top", " TEE ", { confidence: 100 }),
    item("bottom", "sweatpants", { confidence: 100 }), item("shoes", "slides", { confidence: 100 })], "", "");
  assert(outfits.length);
  assert(outfits.flat().every((i) => Number.isFinite(i.score) && i.score >= 0 && i.score <= 1));
});

test("embeddings are shared per item description instead of per combination", async () => {
  let active = 0, peak = 0;
  const calls = [];
  const suggest = engine(async (text) => {
    calls.push(text);
    peak = Math.max(peak, ++active);
    await new Promise(setImmediate);
    active--;
    return [1, 0];
  });
  const wardrobe = [...Array.from({ length: 10 }, (_, i) => item(`top${i}`, "shirt")),
    ...Array.from({ length: 10 }, (_, i) => item(`bottom${i}`, "jeans")), item("shoe", "shoes")];
  await suggest(wardrobe, "", "");
  const firstCount = calls.length;
  assert(firstCount <= 4, `Expected three item descriptions plus context, got ${firstCount}`);
  assert(peak <= 4);
  await suggest(wardrobe, "", "");
  assert.equal(calls.length, firstCount);
});

test("transient embedding failures can recover on the next generation", async () => {
  let fail = true, calls = 0;
  const suggest = engine(async () => { calls++; if (fail) throw new Error("offline"); return [1, 0]; });
  const offline = await suggest(closet(), "", "");
  const firstCount = calls;
  fail = false;
  const online = await suggest(closet(), "", "");
  assert(offline.length && online.length);
  assert(calls > firstCount);
});

test("overlapping outfit generations share the same four-request limit", async () => {
  let active = 0, peak = 0;
  const suggest = engine(async () => {
    peak = Math.max(peak, ++active);
    await new Promise(setImmediate);
    active--;
    return [1, 0];
  });
  await Promise.all(Array.from({ length: 4 }, (_, index) => suggest(
    closet().map((i) => ({ ...i, color: ["Red", "White", "Navy", "Gray"][index] })), "", "",
  )));
  assert(peak <= 4);
});

test("hot-weather matching can choose an outfit without a heavy coat", async () => {
  const wardrobe = closet().map((i) => ({ ...i, weight: "light", breathability: "high" }));
  wardrobe.push(item("coat", "coat", { weight: "heavy", insulated: true }));
  const outfits = await engine()(wardrobe, "", "", "casual", "hot");
  assert(!outfits[0].some((i) => i.id === "coat"));
});

test("top results include different core outfits before accessory-only variants", async () => {
  const wardrobe = [...closet(), item("another-top", "t-shirt"), item("hat", "hat"), item("belt", "belt")];
  const outfits = await engine()(wardrobe, "", "");
  const topFor = (outfit) => outfit.find((i) => ["top", "another-top"].includes(i.id)).id;
  assert.notEqual(topFor(outfits[0]), topFor(outfits[1]));
});
