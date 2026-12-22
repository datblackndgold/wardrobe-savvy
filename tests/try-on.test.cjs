const test = require("node:test");
const assert = require("node:assert/strict");
const loadTs = require("./load-ts.cjs");
const { serializeTryOnItems } = loadTs("src/utils/tryOn/serialize.ts");
const placement = loadTs("src/utils/tryOn/placement.ts");
const shirt = () => ({ id: "shirt", imageUrl: "shirt.png", category: "dress shirt", color: "White", confidence: undefined,
  transform: { x: 10, y: -20, scale: 1, rotation: 12, opacity: 0.8 } });

test("Firestore snapshots omit undefined fields and retain exact transforms", () => {
  const [saved] = serializeTryOnItems([shirt()]);
  assert(!Object.hasOwn(saved, "confidence"));
  assert.deepEqual(saved.transform, shirt().transform);
  assert(!Object.values(saved).includes(undefined));
});

test("invalid transforms and duplicate clothing items are rejected before upload", () => {
  assert.throws(() => serializeTryOnItems([shirt(), shirt()]), /duplicate/);
  assert.throws(() => serializeTryOnItems([{ ...shirt(), transform: { ...shirt().transform, scale: NaN } }]), /reset/);
  assert.throws(() => serializeTryOnItems([{ ...shirt(), transform: { ...shirt().transform, opacity: 2 } }]), /reset/);
});

test("dress shirts are placed as tops, while shoes start below the torso", () => {
  assert.equal(placement.groupForCategory("Dress Shirt"), "top");
  assert.equal(placement.groupForCategory("dress"), "dress");
  assert.equal(placement.groupForCategory("dress shoes"), "shoes");
  const rect = { left: 0, top: 0, w: 300, h: 500 };
  assert(placement.defaultOffsetForGroup("shoes", rect).y > placement.defaultOffsetForGroup("top", rect).y);
  assert.equal(placement.looksNewlyAdded(shirt().transform), false);
});

function storageHarness({ failUpload = 0, failWrite = false, confirmed = false, failConfirm = false } = {}) {
  const uploads = [], deleted = [];
  let payload;
  const { saveTryOnToCloud } = loadTs("src/utils/tryOn/saveTryOn.ts", {
    "react-native": { Platform: { OS: "android" } },
    "../../firebase.ts": { db: {}, storage: {} },
    "firebase/firestore": {
      collection: () => ({}), doc: () => ({ id: "new-tryon" }), serverTimestamp: () => "server-time",
      setDoc: async (_, data) => { payload = data; if (failWrite) throw new Error("write failed"); },
      getDocFromServer: async () => { if (failConfirm) throw new Error("offline"); return { exists: () => confirmed }; },
    },
    "firebase/storage": {
      ref: (_, path) => ({ fullPath: path }),
      uploadBytes: async (ref) => { uploads.push(ref.fullPath); if (uploads.length === failUpload) throw new Error("upload failed"); },
      getDownloadURL: async (ref) => `https://example.test/${ref.fullPath}`,
      deleteObject: async (ref) => { deleted.push(ref.fullPath); },
    },
  });
  const input = { uid: "owner", items: [shirt()], basePhotoUri: "data:image/jpeg;base64,YQ==", compositeUri: "data:image/jpeg;base64,Yg==" };
  return { save: () => saveTryOnToCloud(input), uploads, deleted, payload: () => payload };
}

test("successful try-on saves persist a valid snapshot and both images", async () => {
  const h = storageHarness();
  const result = await h.save();
  assert.equal(h.uploads.length, 2);
  assert.equal(result.tryOnId, "new-tryon");
  assert(!Object.hasOwn(h.payload().items[0], "confidence"));
  assert.deepEqual(h.deleted, []);
});

test("a failed second upload cleans up this save's images", async () => {
  const h = storageHarness({ failUpload: 2 });
  await assert.rejects(h.save(), /upload failed/);
  assert.deepEqual(h.deleted, h.uploads);
  assert.equal(h.payload(), undefined);
});

test("a lost write response preserves images when the server confirms success", async () => {
  const h = storageHarness({ failWrite: true, confirmed: true });
  assert.equal((await h.save()).tryOnId, "new-tryon");
  assert.deepEqual(h.deleted, []);
});

test("a confirmed failed metadata write cleans up uploaded images", async () => {
  const h = storageHarness({ failWrite: true });
  await assert.rejects(h.save(), /write failed/);
  assert.deepEqual(h.deleted, h.uploads);
});

test("an ambiguous save preserves photos and directs the user to history", async () => {
  const h = storageHarness({ failWrite: true, failConfirm: true });
  await assert.rejects(h.save(), /Check Try-On History/);
  assert.deepEqual(h.deleted, []);
});
