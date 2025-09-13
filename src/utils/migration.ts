// src/utils/migration.ts
import {
  collection,
  getDocs,
  query,
  where,
  writeBatch,
  doc,
  serverTimestamp,
  Firestore,
} from "firebase/firestore";

interface MigrateOptions {
  db: Firestore;
  fromUid: string;
  toUid: string;
  wardrobeCollectionName?: string; // default "wardrobe"
}

/**
 * Migrate user data if fromUid !== toUid. No-op if uids match.
 * Copies favorites & savedOutfits docs; reparents wardrobe items (ownerUid).
 */
export async function migrateIfNeeded(opts: MigrateOptions): Promise<{ migrated: boolean }> {
  const {
    db,
    fromUid,
    toUid,
    wardrobeCollectionName = "wardrobe",
  } = opts;

  if (!fromUid || !toUid || fromUid === toUid) {
    return { migrated: false };
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  // 1) favorites
  {
    const src = collection(db, "users", fromUid, "favorites");
    const snap = await getDocs(src);
    snap.forEach((d) => {
      const dstRef = doc(db, "users", toUid, "favorites", d.id);
      batch.set(dstRef, { ...d.data(), migratedAt: now }, { merge: true });
    });
  }

  // 2) savedOutfits
  {
    const src = collection(db, "users", fromUid, "savedOutfits");
    const snap = await getDocs(src);
    snap.forEach((d) => {
      const dstRef = doc(db, "users", toUid, "savedOutfits", d.id);
      batch.set(dstRef, { ...d.data(), migratedAt: now }, { merge: true });
    });
  }

  // 3) wardrobe items (global collection with ownerUid field)
  {
    const ward = collection(db, wardrobeCollectionName);
    const qWard = query(ward, where("ownerUid", "==", fromUid));
    const snap = await getDocs(qWard);
    snap.forEach((d) => {
      const dstRef = doc(db, wardrobeCollectionName, d.id);
      batch.set(dstRef, { ...d.data(), ownerUid: toUid, migratedAt: now }, { merge: true });
    });
  }

  await batch.commit();
  return { migrated: true };
}
