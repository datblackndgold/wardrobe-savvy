// functions/src/removeBg.ts
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

// Keep this aligned with your other functions
const REGION = "us-central1";

// Secret: you already ran `firebase functions:secrets:set REMOVEBG_API_KEY`
const REMOVEBG_API_KEY = defineSecret("REMOVEBG_API_KEY");

/**
 * Callable input
 * base64 can be:
 * - raw base64 string
 * - data URL like: data:image/jpeg;base64,....
 */
type RemoveBgInput = {
  base64: string;
  // optional: allow client to request size; remove.bg supports "auto", "preview", "full", "4k"
  size?: "auto" | "preview" | "full" | "4k";
};

type RemoveBgOutput = {
  pngBase64: string; // raw base64 (no data URL prefix)
};

function stripDataUrlPrefix(b64: string): string {
  if (!b64) return "";
  // If it’s a data URL: data:image/...;base64,<data>
  const idx = b64.indexOf("base64,");
  if (idx !== -1) return b64.slice(idx + "base64,".length).trim();
  return b64.trim();
}

/**
 * Estimate decoded bytes of a base64 string WITHOUT decoding it first.
 * Useful to reject huge payloads early.
 */
function estimateBase64Bytes(b64: string): number {
  // base64 length * 3/4 minus padding
  const len = b64.length;
  if (len === 0) return 0;

  let padding = 0;
  if (b64.endsWith("==")) padding = 2;
  else if (b64.endsWith("=")) padding = 1;

  return Math.floor((len * 3) / 4) - padding;
}

async function safeParseRemoveBgError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    // remove.bg often returns JSON like: { errors: [{ title, detail }] }
    try {
      const j = JSON.parse(text);
      const first = j?.errors?.[0];
      const msg = first?.title || first?.detail || text;
      return String(msg).slice(0, 400);
    } catch {
      return String(text).slice(0, 400);
    }
  } catch {
    return `remove.bg request failed with status ${res.status}`;
  }
}

export const removeBg = onCall(
  {
    region: REGION,
    secrets: [REMOVEBG_API_KEY],
    timeoutSeconds: 60,
    memory: "256MiB",
    // Callable functions don’t need CORS, but leaving it on is fine
    cors: true,
  },
  async (request): Promise<RemoveBgOutput> => {
    // IMPORTANT: protect your paid API from abuse
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "You must be signed in to remove backgrounds.");
    }

    const data = (request.data || {}) as Partial<RemoveBgInput>;
    const base64Raw = typeof data.base64 === "string" ? data.base64 : "";
    const size = (data.size || "auto") as RemoveBgInput["size"];

    if (!base64Raw) {
      throw new HttpsError("invalid-argument", "Missing required field: base64");
    }

    const base64 = stripDataUrlPrefix(base64Raw);
    if (!base64) {
      throw new HttpsError("invalid-argument", "base64 was empty after stripping prefix.");
    }

    // ---- Size limits (Callable payload + cost control) ----
    // Keep this conservative so:
    // - Firebase callable payload doesn’t choke
    // - remove.bg request stays fast
    //
    // 6MB decoded image is a practical ceiling for mobile uploads.
    const decodedBytes = estimateBase64Bytes(base64);
    const MAX_INPUT_BYTES = 6 * 1024 * 1024; // 6MB

    if (decodedBytes <= 0 || Number.isNaN(decodedBytes)) {
      throw new HttpsError("invalid-argument", "Invalid base64 input.");
    }
    if (decodedBytes > MAX_INPUT_BYTES) {
      throw new HttpsError(
        "resource-exhausted",
        `Image too large (${Math.round(decodedBytes / 1024 / 1024)}MB). Please resize/compress before background removal.`
      );
    }

    const apiKey = REMOVEBG_API_KEY.value();
    if (!apiKey) {
      throw new HttpsError("failed-precondition", "REMOVEBG_API_KEY secret is not available.");
    }

    // Use global fetch (Node 18/20). Avoid heavy deps to prevent deploy analyzer timeouts.
    const fetchFn = (globalThis as any).fetch as typeof fetch | undefined;
    if (!fetchFn) {
      throw new HttpsError(
        "internal",
        "fetch() not available in this runtime. Ensure Functions runtime is Node 18+."
      );
    }

    try {
      logger.info("[removeBg] Request start", {
        uid: request.auth.uid,
        approxMb: Number((decodedBytes / 1024 / 1024).toFixed(2)),
        size,
      });

      const res = await fetchFn("https://api.remove.bg/v1.0/removebg", {
        method: "POST",
        headers: {
          "X-Api-Key": apiKey,
          "Content-Type": "application/json",
          Accept: "image/png",
        },
        body: JSON.stringify({
          image_file_b64: base64,
          size,
          format: "png",
        }),
      });

      if (!res.ok) {
        const msg = await safeParseRemoveBgError(res);

        // Map common statuses to useful callable errors
        if (res.status === 402) {
          throw new HttpsError("failed-precondition", `remove.bg payment/plan issue: ${msg}`);
        }
        if (res.status === 429) {
          throw new HttpsError("resource-exhausted", `remove.bg rate limited: ${msg}`);
        }
        if (res.status >= 400 && res.status < 500) {
          throw new HttpsError("invalid-argument", `remove.bg rejected input: ${msg}`);
        }
        throw new HttpsError("internal", `remove.bg failed: ${msg}`);
      }

      const arrayBuffer = await res.arrayBuffer();
      const pngBuffer = Buffer.from(arrayBuffer);
      const pngBase64 = pngBuffer.toString("base64");

      // Guard output size too (callable response payload limit safety)
      const outBytes = pngBuffer.byteLength;
      const MAX_OUTPUT_BYTES = 7 * 1024 * 1024; // 7MB
      if (outBytes > MAX_OUTPUT_BYTES) {
        throw new HttpsError(
          "resource-exhausted",
          `Output PNG too large (${Math.round(outBytes / 1024 / 1024)}MB). Resize input image before removal.`
        );
      }

      logger.info("[removeBg] Success", {
        uid: request.auth.uid,
        outMb: Number((outBytes / 1024 / 1024).toFixed(2)),
      });

      return { pngBase64 };
    } catch (err: any) {
      // If it’s already an HttpsError, rethrow as-is
      if (err?.code && typeof err.code === "string") throw err;

      logger.error("[removeBg] Unexpected error", { message: err?.message || String(err) });
      throw new HttpsError("internal", err?.message || "Background removal failed.");
    }
  }
);
