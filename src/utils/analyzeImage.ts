// src/utils/analyzeImage.ts
// Expo SDK 54: use the legacy shim so readAsStringAsync is supported without warnings.
import * as FileSystem from "expo-file-system/legacy";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase.ts";

interface VisionResponse {
  responses?: Array<{
    labelAnnotations?: Array<{
      description?: string;
      score?: number;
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
  palette?: Array<{ name: string; hex: string }>;
};

/* ------------------------ Small safety helpers ------------------------ */
function safeString(v: unknown, fallback: string) {
  const s = typeof v === "string" ? v : "";
  const t = s.trim();
  return t.length ? t : fallback;
}

function clamp01(n: unknown) {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

/* ------------------- Clothing label normalization -------------------- */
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

function normalizeCategory(raw: unknown): string {
  const lower = safeString(raw, "unknown").toLowerCase().trim();
  if (!lower) return "unknown";
  return normalizationMap[lower] || lower;
}

function isClothingCategory(cat: string) {
  const c = normalizeCategory(cat);
  return clothingKeywords.includes(c);
}

/* -------------------- Color helpers (RGB -> name) -------------------- */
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
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0;
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v;
}

function rgbToHex(rgb: { red?: number; green?: number; blue?: number }): string {
  const r = clampByte(rgb.red);
  const g = clampByte(rgb.green);
  const b = clampByte(rgb.blue);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
    .toString(16)
    .padStart(2, "0")}`;
}

function colorDistance(a: [number, number, number], b: [number, number, number]) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function rgbToColorName(rgb: { red?: number; green?: number; blue?: number }): string {
  const input: [number, number, number] = [
    clampByte(rgb.red),
    clampByte(rgb.green),
    clampByte(rgb.blue),
  ];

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

/* ------------------------------- Main ------------------------------- */
/**
 * IMPORTANT CHANGE:
 * This function now NEVER throws. It always returns a safe result.
 * That prevents UI crashes like: "Cannot read property 'toUpperCase' of undefined"
 * when a screen assumes category/color exist.
 */
export async function analyzeImage(uri: string): Promise<AnalyzeResult> {
  // Always return safe defaults if anything goes sideways.
  const fallback: AnalyzeResult = {
    category: "unknown",
    color: "Unknown",
    confidence: 0,
    palette: [],
  };

  try {
    if (!uri) return fallback;

    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: "base64" as any,
    });

    // 1) Google Vision via callable
    const visionAnnotate = httpsCallable(functions, "visionAnnotate");
    const visionRes = await visionAnnotate({ base64 });
    const data: VisionResponse = (visionRes?.data ?? {}) as VisionResponse;

    const first = data.responses?.[0] ?? {};
    const labelAnn = Array.isArray(first.labelAnnotations) ? first.labelAnnotations : [];

    const clothingLabel = labelAnn.find((l) =>
      isClothingCategory(normalizeCategory(l?.description))
    );
    const fallbackLabel = labelAnn[0];

    let category = normalizeCategory(
      clothingLabel?.description ?? fallbackLabel?.description ?? "unknown"
    );

    let confidence = clamp01(clothingLabel?.score ?? fallbackLabel?.score ?? 0);

    // 2) OpenAI fallback via callable (NO OpenAI in the client)
    // Only use this if Vision isn't confident OR not in our known list.
    const known = isClothingCategory(category);
    if (!known || confidence < 0.5) {
      try {
        const openaiVisionGuess = httpsCallable(functions, "openaiVisionGuess");
        const guessRes = await openaiVisionGuess({ base64 });
        const guess = (guessRes?.data as any)?.category;

        if (typeof guess === "string" && guess.trim().length) {
          category = normalizeCategory(guess);
          // keep the higher of the two confidences (don't reduce)
          confidence = Math.max(confidence, 0.9);
        }
      } catch (e) {
        console.warn("[analyzeImage] openaiVisionGuess callable failed:", e);
      }
    }

    // Palette / dominant color
    const dom =
      first.imagePropertiesAnnotation?.dominantColors?.colors &&
      Array.isArray(first.imagePropertiesAnnotation?.dominantColors?.colors)
        ? first.imagePropertiesAnnotation?.dominantColors?.colors
        : [];

    const palette: Array<{ name: string; hex: string }> = [];
    let color = "Unknown";

    if (dom.length > 0) {
      for (const c of dom.slice(0, 8)) {
        const rgb = {
          red: c?.color?.red,
          green: c?.color?.green,
          blue: c?.color?.blue,
        };
        const hex = rgbToHex(rgb);
        const name = rgbToColorName(rgb);
        palette.push({ name: safeString(name, "Unknown"), hex });
      }

      // Use top dominant for "main" color
      const top = dom[0]?.color;
      color = rgbToColorName(top ?? { red: 0, green: 0, blue: 0 });
      color = safeString(color, "Unknown");
    }

    // Final hard guarantees (never undefined)
    return {
      category: safeString(category, "unknown"),
      color: safeString(color, "Unknown"),
      confidence: clamp01(confidence),
      palette,
    };
  } catch (err) {
    console.warn("[analyzeImage] failed:", err);
    return fallback;
  }
}
