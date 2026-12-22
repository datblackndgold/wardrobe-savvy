const test = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { create, act } = require("react-test-renderer");
const loadTs = require("./load-ts.cjs");
global.IS_REACT_ACT_ENVIRONMENT = true;

function harness() {
  let user = { uid: "alice" }, latest, networkListener;
  const listeners = new Map(), cacheReads = new Map(), writes = [];
  let unsubscribes = 0;
  const { StudioProvider, useStudio } = loadTs("src/features/studio/StudioProvider.tsx", {
    "@react-native-async-storage/async-storage": {
      getItem: (key) => new Promise((resolve) => cacheReads.set(key, resolve)),
      setItem: async (key, value) => { writes.push({ key, value }); },
    },
    "@react-native-community/netinfo": { addEventListener: (callback) => { networkListener = callback; return () => {}; } },
    "firebase/firestore": {
      collection: (_, ...parts) => parts.join("/"),
      onSnapshot: (key, options, next, error) => { const listener = { next, error }; listeners.set(key, listener);
        return () => { unsubscribes++; if (listeners.get(key) === listener) listeners.delete(key); }; },
    },
    "../../firebase.ts": { db: {} },
    "../../context/AuthContext.tsx": { useAuth: () => ({ user }) },
  });
  function Probe() { latest = useStudio(); return null; }
  const tree = () => React.createElement(StudioProvider, null, React.createElement(Probe));
  const cache = (uid, items) => JSON.stringify({ uid, data: { wardrobeItems: items } });
  const snapshot = (items, fromCache = false, hasPendingWrites = false) => ({ metadata: { fromCache, hasPendingWrites }, docs: items.map(({ id, ...data }) => ({ id, data: () => data })) });
  return { tree, cache, snapshot, listeners, cacheReads, writes, latest: () => latest,
    switchUser: (uid) => { user = { uid }; }, network: (status) => networkListener(status), unsubscribes: () => unsubscribes };
}
const shirt = (id) => ({ id, category: "shirt", color: "Navy", imageUrl: `${id}.jpg` });

test("live wardrobe data wins when a slower offline cache arrives", async () => {
  const h = harness(); let renderer;
  await act(async () => { renderer = create(h.tree()); });
  await act(async () => { h.listeners.get("users/alice/wardrobeItems").next(h.snapshot([shirt("live")])); });
  await act(async () => { h.cacheReads.get("wardrobe-studio:v1:alice")(h.cache("alice", [shirt("cached")])); });
  assert.deepEqual(h.latest().items.map((item) => item.id), ["live"]);
  await act(async () => { renderer.unmount(); });
});

test("offline cache stays available when subscriptions fail before the cache loads", async () => {
  const h = harness(); let renderer;
  await act(async () => { renderer = create(h.tree()); });
  await act(async () => { h.network({ isConnected: false }); for (const listener of h.listeners.values()) listener.error(new Error("offline")); });
  await act(async () => { h.cacheReads.get("wardrobe-studio:v1:alice")(h.cache("alice", [shirt("offline")])); });
  assert.equal(h.latest().offline, true);
  assert.equal(h.latest().loading, false);
  assert.deepEqual(h.latest().items.map((item) => item.id), ["offline"]);
  await act(async () => { renderer.unmount(); });
});

test("switching accounts clears private data and ignores the old account's late cache", async () => {
  const h = harness(); let renderer;
  await act(async () => { renderer = create(h.tree()); });
  const oldCache = h.cacheReads.get("wardrobe-studio:v1:alice");
  await act(async () => { h.listeners.get("users/alice/wardrobeItems").next(h.snapshot([shirt("alice-only")])); });
  await act(async () => { h.switchUser("bob"); renderer.update(h.tree()); });
  assert.deepEqual(h.latest().items, []);
  await act(async () => { oldCache(h.cache("alice", [shirt("late-alice")])); });
  assert.deepEqual(h.latest().items, []);
  await act(async () => { h.cacheReads.get("wardrobe-studio:v1:bob")(h.cache("bob", [shirt("bob-only")])); });
  assert.deepEqual(h.latest().items.map((item) => item.id), ["bob-only"]);
  await act(async () => { renderer.unmount(); });
  assert.equal(h.unsubscribes(), 14);
});

test("invalid cached rows are ignored and offline copies use the correct account key", async () => {
  const h = harness(); let renderer;
  await act(async () => { renderer = create(h.tree()); });
  await act(async () => { h.cacheReads.get("wardrobe-studio:v1:alice")(h.cache("alice", [null, 1, {}, shirt("valid")])); });
  assert.deepEqual(h.latest().items.map((item) => item.id), ["valid"]);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 550)); });
  assert(h.writes.length);
  assert(h.writes.every((entry) => entry.key === "wardrobe-studio:v1:alice" && JSON.parse(entry.value).uid === "alice"));
  await act(async () => { renderer.unmount(); });
});

test("empty Firebase memory snapshots cannot suppress a slower durable wardrobe cache", async () => {
  const h = harness(); let renderer;
  await act(async () => { renderer = create(h.tree()); });
  await act(async () => { for (const listener of h.listeners.values()) listener.next(h.snapshot([], true)); });
  assert.equal(h.latest().loading, true);
  await act(async () => { h.cacheReads.get("wardrobe-studio:v1:alice")(h.cache("alice", [shirt("durable")])); });
  assert.deepEqual(h.latest().items.map((item) => item.id), ["durable"]);
  await act(async () => { renderer.unmount(); });
});

test("only a server-confirmed empty closet can clear restored offline clothing", async () => {
  const h = harness(); let renderer;
  await act(async () => { renderer = create(h.tree()); });
  await act(async () => { h.cacheReads.get("wardrobe-studio:v1:alice")(h.cache("alice", [shirt("durable")])); });
  await act(async () => { h.listeners.get("users/alice/wardrobeItems").next(h.snapshot([], true)); });
  assert.equal(h.latest().items.length, 1);
  await act(async () => { h.listeners.get("users/alice/wardrobeItems").next(h.snapshot([], false)); });
  assert.equal(h.latest().items.length, 0);
  await act(async () => { renderer.unmount(); });
});

test("an unconfirmed local deletion cannot replace a durable wardrobe copy", async () => {
  const h = harness(); let renderer;
  await act(async () => { renderer = create(h.tree()); });
  await act(async () => { h.cacheReads.get("wardrobe-studio:v1:alice")(h.cache("alice", [shirt("durable")])); });
  await act(async () => { h.listeners.get("users/alice/wardrobeItems").next(h.snapshot([], false, true)); });
  assert.equal(h.latest().items.length, 1);
  await act(async () => { renderer.unmount(); });
});
