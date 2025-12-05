// src/utils/analyzeImage.ts
// Expo SDK 54: use the legacy shim so readAsStringAsync is supported without warnings.
import * as FileSystem from "expo-file-system/legacy";
import Constants from "expo-constants";
import { askOpenAIVision } from "./openaiVisionFallback.ts";

interface VisionResponse {
  responses?: Array<{
    labelAnnotations?: Array<{
      description: string;
      score: number;
    }>;
    imagePropertiesAnnotation?: {
      dominantColors?: {
        colors?: Array<{
          color?: { red?: number; green?: number; blue?: number };
          score?: number;
        }>;
      };
    };
  }>;
}

export type AnalyzeResult = {
  category: string;
  color: string;
  confidence: number; // 0..1
  palette?: Array<{ name?: string; hex: string }>;
};

// --- Clothing label normalization ---

const clothingKeywords = [
  "shirt",
  "tshirt",
  "t-shirt",
  "blouse",
  "top",
  "hoodie",
  "jacket",
  "coat",
  "sweater",
  "cardigan",
  "dress",
  "pants",
  "jeans",
  "shorts",
  "skirt",
  "leggings",
  "sweatpants",
  "tank top",
];

const normalizationMap: Record<string, string> = {
  "t-shirt": "tshirt",
  tee: "tshirt",
  blazer: "jacket",
  "hooded sweatshirt": "hoodie",
  sweatshirt: "sweater",
  pullover: "sweater",
  "tank top": "top",
  trousers: "pants",
  slacks: "pants",
  "suit jacket": "jacket",
  "long-sleeve shirt": "shirt",
  "short-sleeve shirt": "shirt",
  "denim pants": "jeans",
  "jean pants": "jeans",
  sweatpants: "pants",
  "crop top": "top",
  "hooded jacket": "hoodie",
};

function normalizeCategory(raw: string): string {
  const lower = (raw || "").toLowerCase().trim();
  if (!lower) return "unknown";
  return normalizationMap[lower] || lower;
}

// --- Color helpers (map RGB to nearest CSS color name) ---

const CSS_COLOR_HEX: Record<string, string> = {
  AliceBlue: "#F0F8FF",
  AntiqueWhite: "#FAEBD7",
  Aqua: "#00FFFF",
  Aquamarine: "#7FFFD4",
  Azure: "#F0FFFF",
  Beige: "#F5F5DC",
  Bisque: "#FFE4C4",
  Black: "#000000",
  BlanchedAlmond: "#FFEBCD",
  Blue: "#0000FF",
  BlueViolet: "#8A2BE2",
  Brown: "#A52A2A",
  BurlyWood: "#DEB887",
  CadetBlue: "#5F9EA0",
  Chartreuse: "#7FFF00",
  Chocolate: "#D2691E",
  Coral: "#FF7F50",
  CornflowerBlue: "#6495ED",
  Cornsilk: "#FFF8DC",
  Crimson: "#DC143C",
  Cyan: "#00FFFF",
  DarkBlue: "#00008B",
  DarkCyan: "#008B8B",
  DarkGoldenRod: "#B8860B",
  DarkGray: "#A9A9A9",
  DarkGreen: "#006400",
  DarkKhaki: "#BDB76B",
  DarkMagenta: "#8B008B",
  DarkOliveGreen: "#556B2F",
  DarkOrange: "#FF8C00",
  DarkOrchid: "#9932CC",
  DarkRed: "#8B0000",
  DarkSalmon: "#E9967A",
  DarkSeaGreen: "#8FBC8F",
  DarkSlateBlue: "#483D8B",
  DarkSlateGray: "#2F4F4F",
  DarkTurquoise: "#00CED1",
  DarkViolet: "#9400D3",
  DeepPink: "#FF1493",
  DeepSkyBlue: "#00BFFF",
  DimGray: "#696969",
  DodgerBlue: "#1E90FF",
  FireBrick: "#B22222",
  FloralWhite: "#FFFAF0",
  ForestGreen: "#228B22",
  Fuchsia: "#FF00FF",
  Gainsboro: "#DCDCDC",
  GhostWhite: "#F8F8FF",
  Gold: "#FFD700",
  GoldenRod: "#DAA520",
  Gray: "#808080",
  Green: "#008000",
  GreenYellow: "#ADFF2F",
  HoneyDew: "#F0FFF0",
  HotPink: "#FF69B4",
  IndianRed: "#CD5C5C",
  Indigo: "#4B0082",
  Ivory: "#FFFFF0",
  Khaki: "#F0E68C",
  Lavender: "#E6E6FA",
  LawnGreen: "#7CFC00",
  LemonChiffon: "#FFFACD",
  LightBlue: "#ADD8E6",
  LightCoral: "#F08080",
  LightCyan: "#E0FFFF",
  LightGoldenRodYellow: "#FAFAD2",
  LightGray: "#D3D3D3",
  LightGreen: "#90EE90",
  LightPink: "#FFB6C1",
  LightSalmon: "#FFA07A",
  LightSeaGreen: "#20B2AA",
  LightSkyBlue: "#87CEFA",
  LightSlateGray: "#778899",
  LightSteelBlue: "#B0C4DE",
  LightYellow: "#FFFFE0",
  Lime: "#00FF00",
  LimeGreen: "#32CD32",
  Linen: "#FAF0E6",
  Magenta: "#FF00FF",
  Maroon: "#800000",
  MediumAquaMarine: "#66CDAA",
  MediumBlue: "#0000CD",
  MediumOrchid: "#BA55D3",
  MediumPurple: "#9370DB",
  MediumSeaGreen: "#3CB371",
  MediumSlateBlue: "#7B68EE",
  MediumTurquoise: "#48D1CC",
  MediumVioletRed: "#C71585",
  MidnightBlue: "#191970",
  MintCream: "#F5FFFA",
  MistyRose: "#FFE4E1",
  Moccasin: "#FFE4B5",
  NavajoWhite: "#FFDEAD",
  Navy: "#000080",
  Olive: "#808000",
  OliveDrab: "#6B8E23",
  Orange: "#FFA500",
  OrangeRed: "#FF4500",
  Orchid: "#DA70D6",
  PaleGoldenRod: "#EEE8AA",
  PaleGreen: "#98FB98",
  PaleTurquoise: "#AFEEEE",
  PaleVioletRed: "#DB7093",
  PapayaWhip: "#FFEFD5",
  PeachPuff: "#FFDAB9",
  Peru: "#CD853F",
  Pink: "#FFC0CB",
  Plum: "#DDA0DD",
  PowderBlue: "#B0E0E6",
  Purple: "#800080",
  RebeccaPurple: "#663399",
  Red: "#FF0000",
  RosyBrown: "#BC8F8F",
  RoyalBlue: "#4169E1",
  SaddleBrown: "#8B4513",
  Salmon: "#FA8072",
  SandyBrown: "#F4A460",
  SeaGreen: "#2E8B57",
  SeaShell: "#FFF5EE",
  Sienna: "#A0522D",
  Silver: "#C0C0C0",
  SkyBlue: "#87CEEB",
  SlateBlue: "#6A5ACD",
  SlateGray: "#708090",
  Snow: "#FFFAFA",
  SpringGreen: "#00FF7F",
  SteelBlue: "#4682B4",
  Tan: "#D2B48C",
  Teal: "#008080",
  Thistle: "#D8BFD8",
  Tomato: "#FF6347",
  Turquoise: "#40E0D0",
  Violet: "#EE82EE",
  Wheat: "#F5DEB3",
  White: "#FFFFFF",
  WhiteSmoke: "#F5F5F5",
  Yellow: "#FFFF00",
  YellowGreen: "#9ACD32",
};

function hexToRgb(hex: string): [number, number, number] {
  const parsed = /^#?([a-f\d]{6})$/i.exec(hex);
  if (!parsed) return [0, 0, 0];
  const int = parseInt(parsed[1], 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

function clampByte(n?: number): number {
  if (!Number.isFinite(n as number)) return 0;
  const v = n as number;
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v;
}

function rgbToHex(rgb: { red?: number; green?: number; blue?: number }): string {
  const r = clampByte(rgb.red);
  const g = clampByte(rgb.green);
  const b = clampByte(rgb.blue);

  const rh = r.toString(16).padStart(2, "0");
  const gh = g.toString(16).padStart(2, "0");
  const bh = b.toString(16).padStart(2, "0");

  // Always returns a valid 7-char hex like "#112233"
  return `#${rh}${gh}${bh}`;
}

function colorDistance(a: [number, number, number], b: [number, number, number]) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function rgbToColorName(rgb: { red: number; green: number; blue: number }): string {
  const input: [number, number, number] = [rgb.red, rgb.green, rgb.blue];
  let closestName = "Unknown";
  let minDist = Infinity;

  for (const [name, hex] of Object.entries(CSS_COLOR_HEX)) {
    const candidate = hexToRgb(hex);
    const dist = colorDistance(input, candidate);
    if (dist < minDist) {
      minDist = dist;
      closestName = name;
    }
  }
  return closestName;
}

// --- Main ---

export async function analyzeImage(uri: string): Promise<AnalyzeResult> {
  try {
    // Read image → base64 (keep literal to avoid enum typing issues)
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: "base64" as any,
    });

    // Resolve Google Vision key from app config
    const constantsAny = Constants as any;
    const expoCfg = constantsAny.expoConfig ?? constantsAny.manifest;
    const apiKey: string | undefined = expoCfg?.extra?.GOOGLE_VISION_API_KEY;

    if (!apiKey) {
      throw new Error("Google Vision API key not found in Constants.extra.");
    }

    // Build request
    const body = {
      requests: [
        {
          image: { content: base64 },
          features: [
            { type: "LABEL_DETECTION", maxResults: 10 },
            { type: "IMAGE_PROPERTIES", maxResults: 1 },
          ],
        },
      ],
    };

    // Call Vision
    const resp = await fetch(
      `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );

    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new Error(text || `Vision API error: ${resp.status}`);
    }

    const data: VisionResponse = await resp.json();
    const first = data.responses?.[0] ?? {};
    const labelAnn = first.labelAnnotations ?? [];

    // --- Category from labels (normalized) ---
    const clothingLabel = labelAnn.find((l) =>
      clothingKeywords.includes(normalizeCategory(l.description))
    );
    const fallbackLabel = labelAnn[0];

    let category = normalizeCategory(
      clothingLabel?.description || fallbackLabel?.description || "unknown"
    );
    let confidence = clothingLabel?.score ?? fallbackLabel?.score ?? 0;

    // If low/unclear, ask OpenAI vision to guess a clothing category
    const isKnown = clothingKeywords.includes(category);
    if (!isKnown || confidence < 0.5) {
      try {
        const guess = await askOpenAIVision(base64);
        if (guess) {
          category = normalizeCategory(guess);
          confidence = Math.max(confidence, 0.9);
        }
      } catch (e) {
        // Non-fatal; keep Google result
        console.warn("[analyzeImage] OpenAI fallback failed:", e);
      }
    }

    // --- Dominant color + palette ---
    const dom =
      first.imagePropertiesAnnotation?.dominantColors?.colors ?? [];

    let color = "Unknown";
    const palette: Array<{ name?: string; hex: string }> = [];

    if (dom && dom.length > 0) {
      // Make sure each entry is safe
      for (const c of dom.slice(0, 8)) {
        const rgb = {
          red: c?.color?.red ?? 0,
          green: c?.color?.green ?? 0,
          blue: c?.color?.blue ?? 0,
        };
        const hex = rgbToHex(rgb); // always returns a valid hex string
        const name = rgbToColorName({
          red: rgb.red,
          green: rgb.green,
          blue: rgb.blue,
        });
        palette.push({ name, hex });
      }

      const top = dom[0]?.color;
      if (top) {
        const topRgb = {
          red: top.red ?? 0,
          green: top.green ?? 0,
          blue: top.blue ?? 0,
        };
        color = rgbToColorName(topRgb);
      }
    }

    return {
      category,
      color,
      confidence,
      palette,
    };
  } catch (err: any) {
    const msg =
      typeof err?.message === "string"
        ? err.message
        : "Image analysis failed. Please try another photo.";
    throw new Error(msg);
  }
}
