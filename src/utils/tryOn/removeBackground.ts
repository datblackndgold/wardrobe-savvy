// src/utils/tryOn/removeBackground.ts
import { httpsCallable, HttpsCallableResult } from "firebase/functions";
import { functions } from "../../firebase.ts";

export type RemoveWardrobeItemBgRequest = {
  itemId: string;
  force: boolean;
};

export type RemoveWardrobeItemBgResponse = {
  alreadyHadCutout: boolean;
  tryOnPngUrl: string;
  path?: string;
};

export type RemoveBgBase64Request = {
  base64: string;
};

export type RemoveBgBase64Response = {
  pngBase64?: string; // if your function returns base64
  url?: string; // if your function returns a Storage URL instead
  contentType?: string;
};

function asNonEmptyString(v: any): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length ? s : null;
}

/**
 * Wardrobe Savvy:
 * - Calls callable: removeWardrobeItemBackground
 * - Callable reads wardrobeItem.imageUrl, generates cutout, writes tryOnPngUrl into Firestore
 * - Returns tryOnPngUrl so the app can use it immediately
 */
export async function removeBackgroundForWardrobeItem(itemId: string, force = false) {
  const cleanId = asNonEmptyString(itemId);
  if (!cleanId) throw new Error("Missing itemId.");

  const fn = httpsCallable<RemoveWardrobeItemBgRequest, RemoveWardrobeItemBgResponse>(
    functions,
    "removeWardrobeItemBackground"
  );

  const res: HttpsCallableResult<RemoveWardrobeItemBgResponse> = await fn({
    itemId: cleanId,
    force: !!force,
  });

  const data = res.data;

  const url = asNonEmptyString((data as any)?.tryOnPngUrl);
  if (!url) {
    throw new Error(
      "removeWardrobeItemBackground returned no tryOnPngUrl (check callable response + Firestore write)."
    );
  }

  return url;
}

/**
 * Optional utility: remove background from raw base64 image
 * Calls callable: removeBg
 *
 * Depending on your function, it may return:
 * - { pngBase64 } OR
 * - { url } (Storage URL)
 */
export async function removeBackgroundFromBase64(base64: string) {
  const clean = asNonEmptyString(base64);
  if (!clean) throw new Error("Missing base64.");

  const fn = httpsCallable<RemoveBgBase64Request, RemoveBgBase64Response>(functions, "removeBg");
  const res: HttpsCallableResult<RemoveBgBase64Response> = await fn({ base64: clean });

  const data = res.data || {};

  const pngBase64 = asNonEmptyString((data as any)?.pngBase64);
  const url = asNonEmptyString((data as any)?.url);

  if (!pngBase64 && !url) {
    throw new Error("removeBg returned neither pngBase64 nor url.");
  }

  return {
    pngBase64: pngBase64 || undefined,
    url: url || undefined,
    contentType: asNonEmptyString((data as any)?.contentType) || undefined,
  };
}
