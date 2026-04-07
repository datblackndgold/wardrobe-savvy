// src/components/TryOnCanvas.tsx
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { View, Image, StyleSheet, LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import type { TryOnItemSnapshot, TryOnTransform } from "../utils/tryOn/saveTryOn.ts";

type Props = {
  basePhotoUri: string;
  items: TryOnItemSnapshot[];
  activeId: string | null;
  onSetActive: (id: string) => void;
  onChangeItemTransform: (id: string, tr: TryOnTransform) => void;
};

type Size = { w: number; h: number };
type Rect = { left: number; top: number; w: number; h: number };
type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

function clamp(n: number, min: number, max: number) {
  "worklet";
  return Math.max(min, Math.min(max, n));
}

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

function groupForCategory(category: string): CatGroup {
  const c = normalize(category);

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
function sizeRatioForGroup(g: CatGroup) {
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
function defaultOffsetForGroup(g: CatGroup, baseRect: Rect) {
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
function looksNewlyAdded(tr?: TryOnTransform) {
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

function OverlayItem({
  id,
  imageUrl,
  isActive,
  initialTransform,
  overlaySize,
  baseLeft,
  baseTop,
  bounds,
  layerIndex,
  onSetActive,
  onChangeTransform,
}: {
  id: string;
  imageUrl: string;
  isActive: boolean;
  initialTransform: TryOnTransform;
  overlaySize: number;
  baseLeft: number;
  baseTop: number;
  bounds: Bounds;
  layerIndex: number;
  onSetActive: (id: string) => void;
  onChangeTransform: (id: string, tr: TryOnTransform) => void;
}) {
  const x = useSharedValue(initialTransform.x ?? 0);
  const y = useSharedValue(initialTransform.y ?? 0);
  const scale = useSharedValue(initialTransform.scale ?? 1);
  const rotation = useSharedValue(initialTransform.rotation ?? 0); // degrees
  const opacity = useSharedValue(initialTransform.opacity ?? 1);

  // keep in sync if parent loads a saved try-on
  useEffect(() => {
    x.value = initialTransform.x ?? 0;
    y.value = initialTransform.y ?? 0;
    scale.value = initialTransform.scale ?? 1;
    rotation.value = initialTransform.rotation ?? 0;
    opacity.value = initialTransform.opacity ?? 1;
  }, [initialTransform, x, y, scale, rotation, opacity]);

  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startRot = useSharedValue(0);

  const tap = useMemo(() => {
    return Gesture.Tap().onStart(() => {
      runOnJS(onSetActive)(id);
    });
  }, [id, onSetActive]);

  const pan = useMemo(() => {
    return Gesture.Pan()
      .enabled(isActive)
      .onBegin(() => {
        startX.value = x.value;
        startY.value = y.value;
      })
      .onUpdate((e) => {
        const nx = startX.value + e.translationX;
        const ny = startY.value + e.translationY;

        // Keep overlays from disappearing off the displayed base-photo rect
        x.value = clamp(nx, bounds.minX, bounds.maxX);
        y.value = clamp(ny, bounds.minY, bounds.maxY);
      })
      .onEnd(() => {
        runOnJS(onChangeTransform)(id, {
          x: x.value,
          y: y.value,
          scale: scale.value,
          rotation: rotation.value,
          opacity: opacity.value,
        });
      });
  }, [isActive, bounds, id, onChangeTransform, startX, startY, x, y, scale, rotation, opacity]);

  const pinch = useMemo(() => {
    return Gesture.Pinch()
      .enabled(isActive)
      .onBegin(() => {
        startScale.value = scale.value;
      })
      .onUpdate((e) => {
        const next = startScale.value * e.scale;
        scale.value = clamp(next, 0.25, 4.0);
      })
      .onEnd(() => {
        runOnJS(onChangeTransform)(id, {
          x: x.value,
          y: y.value,
          scale: scale.value,
          rotation: rotation.value,
          opacity: opacity.value,
        });
      });
  }, [isActive, id, onChangeTransform, startScale, scale, x, y, rotation, opacity]);

  const rotate = useMemo(() => {
    return Gesture.Rotation()
      .enabled(isActive)
      .onBegin(() => {
        startRot.value = rotation.value;
      })
      .onUpdate((e) => {
        const deg = (e.rotation * 180) / Math.PI;
        rotation.value = startRot.value + deg;
      })
      .onEnd(() => {
        runOnJS(onChangeTransform)(id, {
          x: x.value,
          y: y.value,
          scale: scale.value,
          rotation: rotation.value,
          opacity: opacity.value,
        });
      });
  }, [isActive, id, onChangeTransform, startRot, rotation, x, y, scale, opacity]);

  const gesture = useMemo(() => Gesture.Simultaneous(tap, pan, pinch, rotate), [tap, pan, pinch, rotate]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: opacity.value,
      transform: [
        { translateX: x.value },
        { translateY: y.value },
        { scale: scale.value },
        { rotate: `${rotation.value}deg` },
      ],
    };
  });

  const zTop = isActive ? 9999 : layerIndex * 10;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          styles.overlayWrap,
          {
            width: overlaySize,
            height: overlaySize,
            left: baseLeft,
            top: baseTop,
            borderWidth: isActive ? 2 : 0,
            zIndex: zTop,
            elevation: zTop, // Android stacking
          },
          animatedStyle,
        ]}
      >
        <Image source={{ uri: imageUrl }} style={styles.overlayImg} resizeMode="contain" />
      </Animated.View>
    </GestureDetector>
  );
}

export default function TryOnCanvas({ basePhotoUri, items, activeId, onSetActive, onChangeItemTransform }: Props) {
  const [layout, setLayout] = useState<Size>({ w: 0, h: 0 });
  const [baseSize, setBaseSize] = useState<Size>({ w: 0, h: 0 });

  // Tracks which IDs we already auto-placed (so we don’t re-apply every render)
  const autoPlacedRef = useRef<Set<string>>(new Set());

  // Get the real base-photo size so we can compute the "contain" rectangle correctly.
  useEffect(() => {
    if (!basePhotoUri) return;
    let cancelled = false;

    Image.getSize(
      basePhotoUri,
      (w, h) => {
        if (cancelled) return;
        setBaseSize({ w, h });
      },
      () => {
        // If getSize fails (some file:// URIs), we just fall back to full layout.
        if (cancelled) return;
        setBaseSize({ w: 0, h: 0 });
      }
    );

    return () => {
      cancelled = true;
    };
  }, [basePhotoUri]);

  const baseRect: Rect = useMemo(() => {
    const W = layout.w;
    const H = layout.h;
    const iw = baseSize.w;
    const ih = baseSize.h;

    if (!W || !H) return { left: 0, top: 0, w: 0, h: 0 };

    // If we don't know image size, assume it fills.
    if (!iw || !ih) return { left: 0, top: 0, w: W, h: H };

    // "contain": fit image within container while preserving aspect ratio
    const s = Math.min(W / iw, H / ih);
    const fitW = iw * s;
    const fitH = ih * s;
    const left = (W - fitW) / 2;
    const top = (H - fitH) / 2;

    return { left, top, w: fitW, h: fitH };
  }, [layout.w, layout.h, baseSize.w, baseSize.h]);

  const baseMin = useMemo(() => {
    if (!baseRect.w || !baseRect.h) return 0;
    return Math.min(baseRect.w, baseRect.h);
  }, [baseRect.w, baseRect.h]);

  const makeBounds = useCallback(
    (overlaySize: number, baseLeft: number, baseTop: number): Bounds => {
      if (!overlaySize) return { minX: -9999, maxX: 9999, minY: -9999, maxY: 9999 };

      // Let the overlay move a bit beyond edges, but not disappear.
      const margin = overlaySize * 0.35;

      // We clamp the translated overlayWrap top-left (baseLeft+tx, baseTop+ty)
      // so it stays mostly inside baseRect.
      const minX = baseRect.left - baseLeft - margin;
      const maxX = baseRect.left + baseRect.w - (baseLeft + overlaySize) + margin;

      const minY = baseRect.top - baseTop - margin;
      const maxY = baseRect.top + baseRect.h - (baseTop + overlaySize) + margin;

      return { minX, maxX, minY, maxY };
    },
    [baseRect.left, baseRect.top, baseRect.w, baseRect.h]
  );

  // ✅ Auto-place NEWLY added items once, based on category (shoes -> bottom, hat -> top, etc.)
  useEffect(() => {
    if (!baseRect.w || !baseRect.h || !items?.length) return;

    items.forEach((it) => {
      if (!it?.id) return;
      if (autoPlacedRef.current.has(it.id)) return;

      const tr = it.transform;
      if (!looksNewlyAdded(tr)) {
        // Treat it as already positioned (saved / edited)
        autoPlacedRef.current.add(it.id);
        return;
      }

      const g = groupForCategory(it.category || "");
      const offset = defaultOffsetForGroup(g, baseRect);

      // Keep current opacity if provided; everything else starts clean.
      onChangeItemTransform(it.id, {
        x: offset.x,
        y: offset.y,
        scale: 1,
        rotation: 0,
        opacity: typeof tr?.opacity === "number" ? tr.opacity : 1,
      });

      autoPlacedRef.current.add(it.id);
    });
  }, [items, baseRect.w, baseRect.h, baseRect.left, baseRect.top, onChangeItemTransform]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setLayout({ w: width, h: height });
  };

  return (
    <View style={styles.root} onLayout={onLayout}>
      <Image source={{ uri: basePhotoUri }} style={styles.base} resizeMode="contain" />

      {baseMin > 0
        ? items.map((it, idx) => {
            const g = groupForCategory(it.category || "");
            const ratio = sizeRatioForGroup(g);

            const overlaySize = Math.round(baseMin * ratio);

            // Center this overlay inside the displayed base-photo rect
            const baseLeft = baseRect.left + (baseRect.w - overlaySize) / 2;
            const baseTop = baseRect.top + (baseRect.h - overlaySize) / 2;

            const bounds = makeBounds(overlaySize, baseLeft, baseTop);

            return (
              <OverlayItem
                key={it.id}
                id={it.id}
                imageUrl={it.imageUrl}
                isActive={activeId === it.id}
                initialTransform={it.transform}
                overlaySize={overlaySize}
                baseLeft={baseLeft}
                baseTop={baseTop}
                bounds={bounds}
                layerIndex={idx}
                onSetActive={onSetActive}
                onChangeTransform={onChangeItemTransform}
              />
            );
          })
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: "100%",
    height: "100%",
    backgroundColor: "#000",
  },
  base: {
    width: "100%",
    height: "100%",
  },
  overlayWrap: {
    position: "absolute",
    borderColor: "#FFFFFF",
    borderRadius: 14,
    // IMPORTANT: don't clip during rotate/scale
    overflow: "visible",
  },
  overlayImg: {
    width: "100%",
    height: "100%",
  },
});
