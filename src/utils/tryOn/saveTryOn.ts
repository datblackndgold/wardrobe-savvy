// src/utils/tryOn/saveTryOn.ts
import { Platform } from "react-native";
import { db, storage } from "../../firebase.ts";
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  getDocFromServer,
  type Timestamp,
} from "firebase/firestore";
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject,
  type StorageReference,
} from "firebase/storage";
import { serializeTryOnItems } from "./serialize.ts";

/**
 * ---------- Types exported for navigation + screens ----------
 * These are NOT Firestore doc types — they are UI + nav-friendly shapes.
 * Rotation is stored in DEGREES for consistency with RN transforms.
 */
export type TryOnTransform = {
  x: number;
  y: number;
  scale: number;
  rotation: number; // degrees
  opacity: number; // 0..1
};

export type TryOnItemSnapshot = {
  id: string;
  imageUrl: string;
  category?: string;
  color?: string;
  confidence?: number;

  // ✅ NEW: each item gets its own transform
  transform: TryOnTransform;
};

export type SaveTryOnInput = {
  uid: string;

  // UI fields
  mood?: string | null;
  note?: string | null;

  // Selected wardrobe items (snapshotted) + per-item transforms
  items: TryOnItemSnapshot[];

  // Local URIs
  basePhotoUri: string;
  compositeUri?: string | null;
};

export type SaveTryOnResult = {
  tryOnId: string;
  basePhotoUrl: string;
  compositeUrl: string | null;
  createdAt: Timestamp | null; // server timestamp on write; null in immediate return
};

async function uriToBlob(uri: string): Promise<Blob> {
  // In Expo/RN, fetch() usually works for file:// URIs.
  const res = await fetch(uri);
  if (!res.ok) {
    throw new Error(`Failed to read file for upload (status ${res.status}).`);
  }
  return await res.blob();
}

async function uploadImageToStorage(params: {
  uid: string;
  tryOnId: string;
  localUri: string;
  filename: string; // e.g. "base.jpg" / "composite.jpg"
  uploads: StorageReference[];
}): Promise<string> {
  const { uid, tryOnId, localUri, filename, uploads } = params;

  // Storage path
  const path = `users/${uid}/tryOns/${tryOnId}/${filename}`;
  const r = storageRef(storage, path);

  const blob = await uriToBlob(localUri);
  uploads.push(r);

  // Best-effort content type by extension
  const lower = filename.toLowerCase();
  const contentType = blob.type?.startsWith("image/") ? blob.type
    : lower.endsWith(".png") ? "image/png" : "image/jpeg";

  try {
    await uploadBytes(r, blob, { contentType });
  } finally {
    (blob as Blob & { close?: () => void }).close?.();
  }
  return await getDownloadURL(r);
}

/**
 * saveTryOnToCloud
 * - Upload base photo (required)
 * - Upload composite image (optional)
 * - Save Firestore doc under: users/{uid}/tryOns/{tryOnId}
 *
 * Schema v2 stores per-item transforms in items[].transform
 */
export async function saveTryOnToCloud(input: SaveTryOnInput): Promise<SaveTryOnResult> {
  const { uid, mood, note, items, basePhotoUri, compositeUri } = input;

  if (!uid) throw new Error("Missing uid.");
  if (!basePhotoUri) throw new Error("Missing base photo.");
  const snapshots = serializeTryOnItems(items);

  // Create Firestore doc ref first so we can use its ID in Storage paths
  const tryOnRef = doc(collection(db, "users", uid, "tryOns"));
  const tryOnId = tryOnRef.id;
  const uploads: StorageReference[] = [];
  let metadataWriteStarted = false;
  const result: SaveTryOnResult = {
    tryOnId, basePhotoUrl: "", compositeUrl: null, createdAt: null,
  };

  try {
    // Upload images
    const basePhotoUrl = await uploadImageToStorage({
      uid,
      tryOnId,
      localUri: basePhotoUri,
      filename: "base.jpg",
      uploads,
    });

    const compositeUrl = compositeUri
      ? await uploadImageToStorage({
          uid,
          tryOnId,
          localUri: compositeUri,
          filename: "composite.jpg",
          uploads,
        })
      : null;
    result.basePhotoUrl = basePhotoUrl;
    result.compositeUrl = compositeUrl;

    // Save metadata to Firestore
    metadataWriteStarted = true;
    await setDoc(tryOnRef, {
      uid,
      mood: mood ?? null,
      note: note ?? null,

      // ✅ items now include per-item transforms
      items: snapshots,

      basePhotoUrl,
      compositeUrl,
      createdAt: serverTimestamp(),
      platform: Platform.OS,

      schemaVersion: 2,
    });

    return result;
  } catch (error) {
    if (metadataWriteStarted) {
      // A lost response can follow a successful write. Never delete photos for that save.
      let confirmed;
      try {
        confirmed = await getDocFromServer(tryOnRef);
      } catch {
        throw new Error("We couldn't confirm this save. Check Try-On History before trying again.");
      }
      if (confirmed.exists()) return result;
    }
    await Promise.allSettled(uploads.map((image) => deleteObject(image)));
    throw error;
  }
}
