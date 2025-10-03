// src/utils/storage.ts
import AsyncStorageModule from "@react-native-async-storage/async-storage";
import { storage } from "../firebase.ts"; // <- must export `storage` from your firebase.ts
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject,
  UploadMetadata,
} from "firebase/storage";

/**
 * Minimal typed surface for AsyncStorage that our app uses.
 */
export type StorageAPI = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const AsyncStorage = AsyncStorageModule as unknown as StorageAPI;

/* ============================================================================
 * AsyncStorage helpers (unchanged)
 * ==========================================================================*/

/**
 * Save any JSON-serializable value to storage.
 * @param key Storage key
 * @param value Any serializable value
 */
export async function saveObject<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[Storage] Failed to save key "${key}":`, err);
  }
}

/**
 * Load a JSON-serialized object from storage.
 * @param key Storage key
 * @param fallback Default value if nothing is stored or parsing fails
 */
export async function loadObject<T>(key: string, fallback: T): Promise<T> {
  try {
    const stored = await AsyncStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch (err) {
    console.warn(`[Storage] Failed to load key "${key}":`, err);
    return fallback;
  }
}

/**
 * Remove a value from storage.
 * @param key Storage key
 */
export async function removeItem(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch (err) {
    console.warn(`[Storage] Failed to remove key "${key}":`, err);
  }
}

/* ============================================================================
 * Firebase Storage helpers (new)
 * ==========================================================================*/

/**
 * Infer a content-type for the given local file URI.
 * Defaults to image/jpeg if we can't guess.
 */
function inferContentType(localUri?: string, fallback: string = "image/jpeg"): string {
  if (!localUri) return fallback;
  const q = localUri.split("?")[0] || localUri;
  const dot = q.lastIndexOf(".");
  if (dot === -1) return fallback;
  const ext = q.slice(dot + 1).toLowerCase();
  switch (ext) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "heic":
    case "heif":
      return "image/heic";
    default:
      return fallback;
  }
}

/**
 * Convert a local file URI (e.g., from ImagePicker) into a Blob.
 * Works in Expo/React Native via fetch().
 */
async function uriToBlob(localUri: string): Promise<Blob> {
  const res = await fetch(localUri);
  const blob = await res.blob();
  return blob;
}

/**
 * Upload an image from a local file URI to Firebase Storage and return a download URL.
 *
 * @param localUri file:// or content:// URI from ImagePicker (or http(s) if you trust the source)
 * @param destPath storage path like `users/${uid}/plannedOutfitsPhotos/${date}.jpg`
 * @param opts optional { contentType?: string, metadata?: UploadMetadata }
 * @returns public download URL
 */
export async function uploadImageAsync(
  localUri: string,
  destPath: string,
  opts?: { contentType?: string; metadata?: UploadMetadata }
): Promise<string> {
  if (!storage) {
    throw new Error(
      "[uploadImageAsync] Firebase storage instance is missing. Ensure you export `storage` from src/firebase.ts"
    );
  }
  if (!localUri || !destPath) {
    throw new Error("[uploadImageAsync] localUri and destPath are required.");
  }

  const blob = await uriToBlob(localUri);
  const ct = opts?.contentType ?? inferContentType(localUri);
  const meta: UploadMetadata = { contentType: ct, ...(opts?.metadata || {}) };

  const ref = storageRef(storage, destPath);
  await uploadBytes(ref, blob, meta);
  const url = await getDownloadURL(ref);
  return url;
}

/**
 * Delete a file at a given Firebase Storage path. No-op if not found.
 *
 * @param destPath storage path like `users/${uid}/plannedOutfitsPhotos/${date}.jpg`
 */
export async function deleteFileAtPath(destPath: string): Promise<void> {
  if (!storage) return;
  if (!destPath) return;
  try {
    const ref = storageRef(storage, destPath);
    await deleteObject(ref);
  } catch (err: any) {
    // Ignore not-found; log others.
    if (err?.code !== "storage/object-not-found") {
      console.warn("[deleteFileAtPath]", err);
    }
  }
}

/* ----------------------------------------------------------------------------
 * Default export keeps parity with your previous module behavior.
 * (It's an AsyncStorage-like object, NOT a function.)
 * --------------------------------------------------------------------------*/
export default AsyncStorage;
