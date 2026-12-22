import type { TryOnTransform } from "./saveTryOn.ts";
type Rect = { left: number; top: number; w: number; h: number };

/** -----------------------------
 *  Category helpers
 *  ----------------------------- */
type CatGroup =
  | "shoes"
  | "pants"
  | "top"
  | "outerwear"
  | "dress"
  | "hat"
  | "bag"
  | "accessory"
  | "unknown";

function normalize(s?: string) {
  return String(s || "").trim().toLowerCase();
}

export function groupForCategory(category: string): CatGroup {
  const c = normalize(category);
  if (c === "dress shirt" || c === "dress shirts") return "top";

  // shoes
  if (
    c.includes("shoe") ||
    c.includes("sneaker") ||
    c.includes("boot") ||
    c.includes("heel") ||
    c.includes("loafer") ||
    c.includes("cleat") ||
    c.includes("slipper") ||
    c.includes("sandal") ||
    c.includes("flip")
  ) {
    return "shoes";
  }

  // pants / bottoms
  if (
    c.includes("pant") ||
    c.includes("jean") ||
    c.includes("trouser") ||
    c.includes("short") ||
    c.includes("skirt") ||
    c.includes("legging") ||
    c.includes("jogger")
  ) {
    return "pants";
  }

  // dresses / one-piece
  if (c.includes("dress") || c.includes("jumpsuit") || c.includes("romper")) {
    return "dress";
  }

  // outerwear
  if (
    c.includes("jacket") ||
    c.includes("coat") ||
    c.includes("hoodie") ||
    c.includes("sweater") ||
    c.includes("cardigan") ||
    c.includes("blazer")
  ) {
    return "outerwear";
  }

  // hats
  if (c.includes("hat") || c.includes("cap") || c.includes("beanie") || c.includes("fedora")) {
    return "hat";
  }

  // bags
  if (c.includes("bag") || c.includes("purse") || c.includes("backpack") || c.includes("tote")) {
    return "bag";
  }

  // tops
  if (
    c.includes("shirt") ||
    c.includes("tee") ||
    c.includes("t-shirt") ||
    c.includes("top") ||
    c.includes("blouse") ||
    c.includes("tank")
  ) {
    return "top";
  }

  // accessories
  if (
    c.includes("belt") ||
    c.includes("watch") ||
    c.includes("bracelet") ||
    c.includes("necklace") ||
    c.includes("ring") ||
    c.includes("earring") ||
    c.includes("scarf") ||
    c.includes("glasses")
  ) {
    return "accessory";
  }

  return "unknown";
}

/**
 * Overlay size ratios by group.
 * These are ratios of the displayed base-photo rect (min dimension).
 */
export function sizeRatioForGroup(g: CatGroup) {
  switch (g) {
    case "shoes":
      return 0.24; // small (fixes "shoe is huge")
    case "hat":
      return 0.22;
    case "bag":
      return 0.28;
    case "accessory":
      return 0.26;
    case "top":
      return 0.46;
    case "outerwear":
      return 0.56;
    case "pants":
      return 0.52;
    case "dress":
      return 0.68;
    default:
      return 0.50;
  }
}

/**
 * Default starting placement offsets (relative to the centered overlay).
 * Positive Y moves down, negative Y moves up.
 */
export function defaultOffsetForGroup(g: CatGroup, baseRect: Rect) {
  const H = baseRect.h || 0;

  switch (g) {
    case "hat":
      return { x: 0, y: -H * 0.32 };
    case "top":
      return { x: 0, y: -H * 0.14 };
    case "outerwear":
      return { x: 0, y: -H * 0.10 };
    case "pants":
      return { x: 0, y: H * 0.12 };
    case "dress":
      return { x: 0, y: H * 0.02 };
    case "shoes":
      return { x: 0, y: H * 0.34 };
    case "bag":
      return { x: H * 0.10, y: H * 0.05 }; // slightly to the right + mid
    case "accessory":
      return { x: 0, y: -H * 0.02 };
    default:
      return { x: 0, y: 0 };
  }
}

/**
 * Heuristic to detect "freshly added" items vs previously positioned.
 * Your selection code seeds new items at x/y multiples of 10 with scale=1, rot=0, opacity=1.
 */
export function looksNewlyAdded(tr?: TryOnTransform) {
  const x = tr?.x ?? 0;
  const y = tr?.y ?? 0;
  const s = tr?.scale ?? 1;
  const r = tr?.rotation ?? 0;
  const o = tr?.opacity ?? 1;

  const close = (a: number, b: number, eps = 0.0001) => Math.abs(a - b) < eps;

  const isSeeded =
    close(s, 1) &&
    close(r, 0) &&
    close(o, 1) &&
    x >= 0 &&
    y >= 0 &&
    x <= 60 &&
    y <= 60 &&
    x % 10 === 0 &&
    y % 10 === 0;

  return isSeeded;
}

