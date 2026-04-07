// src/components/OutfitCard.tsx
import React, { forwardRef, useMemo } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
  TextStyle,
} from "react-native";

export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category?: string;
  color?: string;
};

export type SavedOutfit = {
  id: string;
  name: string;
  tags: string[];
  season: "all" | "spring" | "summer" | "fall" | "winter";
  confidence: number; // 0..1 or 0..100 (we normalize in UI)
  createdAt?: any; // Firestore Timestamp
  items: WardrobeItem[];
  hash?: string;
};

type Props = {
  outfit: SavedOutfit;
  onEdit: (o: SavedOutfit) => void;
  onDelete: (o: SavedOutfit) => void;
  onShare: (o: SavedOutfit) => void;
  containerStyle?: ViewStyle;
  titleStyle?: TextStyle;
};

const CONF = (val: number) => {
  // normalize confidence so UI shows 0..100
  if (val <= 1) return Math.round(val * 100);
  return Math.round(val);
};

const shortSeason = (s: SavedOutfit["season"]) =>
  s === "all" ? "All" : s[0].toUpperCase() + s.slice(1);

const OutfitCard = forwardRef<View, Props>(
  ({ outfit, onEdit, onDelete, onShare, containerStyle, titleStyle }, ref) => {
    const images = outfit.items?.slice(0, 5) ?? [];
    const gridCols = images.length <= 2 ? 2 : 3;

    const rows = useMemo(() => {
      // chunk into rows for a simple grid
      const size = gridCols;
      const arr: WardrobeItem[][] = [];
      for (let i = 0; i < images.length; i += size) {
        arr.push(images.slice(i, i + size));
      }
      return arr;
    }, [images, gridCols]);

    return (
      <View ref={ref} style={[styles.card, containerStyle]}>
        <View style={styles.header}>
          <Text style={[styles.title, titleStyle]} numberOfLines={1}>
            {outfit.name || "Untitled outfit"}
          </Text>
          <View style={styles.badges}>
            <Text style={styles.badge}>{shortSeason(outfit.season)}</Text>
            <Text style={styles.badge}>{CONF(outfit.confidence)}%</Text>
          </View>
        </View>

        <View style={styles.grid}>
          {rows.map((row, rIdx) => (
            <View key={rIdx} style={[styles.row, { justifyContent: "flex-start" }]}>
              {row.map((it) => (
                <Image
                  key={it.id}
                  source={{ uri: it.imageUrl }}
                  style={[
                    styles.img,
                    gridCols === 3 ? styles.imgSmall : styles.imgMedium,
                  ]}
                  resizeMode="cover"
                />
              ))}
              {/* Fillers to keep grid rectangular */}
              {Array.from({ length: gridCols - row.length })
                .fill(0)
                .map((_, i) => (
                  <View
                    key={`f-${rIdx}-${i}`}
                    style={[
                      styles.img,
                      gridCols === 3 ? styles.imgSmall : styles.imgMedium,
                      styles.imgPlaceholder,
                    ]}
                  />
                ))}
            </View>
          ))}
        </View>

        {!!outfit.tags?.length && (
          <View style={styles.tagsWrap}>
            {outfit.tags.slice(0, 4).map((t) => (
              <Text key={t} style={styles.tag}>
                #{t}
              </Text>
            ))}
            {outfit.tags.length > 4 && (
              <Text style={styles.moreTag}>+{outfit.tags.length - 4}</Text>
            )}
          </View>
        )}

        <View style={styles.actions}>
          <TouchableOpacity onPress={() => onEdit(outfit)} style={styles.btn}>
            <Text style={styles.btnText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onShare(outfit)} style={styles.btn}>
            <Text style={styles.btnText}>Share</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onDelete(outfit)} style={[styles.btn, styles.danger]}>
            <Text style={styles.btnText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
);

export default OutfitCard;

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#121212",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  title: {
    flex: 1,
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  badges: {
    flexDirection: "row",
    gap: 6,
    marginLeft: 8,
  },
  badge: {
    color: "#fff",
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  grid: { gap: 6, marginTop: 6, marginBottom: 8 },
  row: { flexDirection: "row", gap: 6 },
  img: {
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  imgSmall: { width: 90, height: 90 },
  imgMedium: { width: 120, height: 120 },
  imgPlaceholder: {
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  tagsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
    marginBottom: 10,
  },
  tag: { color: "#bbb", fontSize: 12 },
  moreTag: { color: "#888", fontSize: 12 },
  actions: { flexDirection: "row", gap: 8, marginTop: 4 },
  btn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  btnText: { color: "#fff", fontWeight: "600" },
  danger: { backgroundColor: "rgba(255,0,0,0.18)" },
});
