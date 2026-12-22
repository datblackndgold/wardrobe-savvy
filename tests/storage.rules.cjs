const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { initializeTestEnvironment, assertSucceeds, assertFails } = require("@firebase/rules-unit-testing");
const { ref, uploadBytes, getBytes, deleteObject } = require("firebase/storage");

if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
  throw new Error("Run these tests inside the Storage emulator; see README.md.");
}
const [host, port] = process.env.FIREBASE_STORAGE_EMULATOR_HOST.split(":");
const projectId = "demo-wardrobe-savvy";
const image = new Uint8Array([137, 80, 78, 71]);
let environment;
test.before(async () => {
  environment = await initializeTestEnvironment({ projectId, storage: {
    host, port: Number(port), rules: fs.readFileSync(path.join(__dirname, "../storage.rules"), "utf8"),
  } });
});
test.after(async () => { await environment?.cleanup(); });
test.beforeEach(async () => { await environment.clearStorage(); });
const ownerRef = () => ref(environment.authenticatedContext("owner").storage(), "users/owner/tryOns/photo.jpg");
async function seedImage() {
  await environment.withSecurityRulesDisabled(async (context) => {
    await uploadBytes(ref(context.storage(), "users/owner/tryOns/photo.jpg"), image, { contentType: "image/jpeg" });
  });
}

test("owners can upload, read, and delete their images", async () => {
  const file = ownerRef();
  await assertSucceeds(uploadBytes(file, image, { contentType: "image/jpeg" }));
  assert.equal((await assertSucceeds(getBytes(file))).byteLength, image.byteLength);
  await assertSucceeds(deleteObject(file));
});

test("other users cannot read, overwrite, or delete an owner's photo", async () => {
  await seedImage();
  const file = ref(environment.authenticatedContext("other").storage(), "users/owner/tryOns/photo.jpg");
  await assertFails(getBytes(file));
  await assertFails(uploadBytes(file, image, { contentType: "image/jpeg" }));
  await assertFails(deleteObject(file));
});

test("signed-out users cannot read or upload private images", async () => {
  await seedImage();
  const file = ref(environment.unauthenticatedContext().storage(), "users/owner/tryOns/photo.jpg");
  await assertFails(getBytes(file));
  await assertFails(uploadBytes(file, image, { contentType: "image/jpeg" }));
});

test("non-image uploads are refused even for the owner", async () => {
  await assertFails(uploadBytes(ownerRef(), image, { contentType: "application/json" }));
});

test("images at or above the ten-MiB limit are refused", async () => {
  await assertFails(uploadBytes(ownerRef(), new Uint8Array(10 * 1024 * 1024), { contentType: "image/jpeg" }));
});

test("owner uploads outside the private user folder are refused", async () => {
  const file = ref(environment.authenticatedContext("owner").storage(), "public/photo.jpg");
  await assertFails(uploadBytes(file, image, { contentType: "image/jpeg" }));
});
