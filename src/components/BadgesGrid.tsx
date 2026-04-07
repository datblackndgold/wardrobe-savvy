import React from "react";
import { View, Text, Image, StyleSheet } from "react-native";

type Badges = Record<string, { earnedAt: any; tier?: number }>;

const BADGE_META: Record<string, { label: string; hint: string; icon?: any }> = {
  starter: { label: "Starter", hint: "Create your profile" },
  persona_minted: { label: "Persona", hint: "Finish style persona" },
  vectorized: { label: "Vectorized", hint: "Save your embedding" },
  curator_t1: { label: "Curator I", hint: "Save 5 outfits" },
  curator_t2: { label: "Curator II", hint: "Save 20 outfits" },
  curator_t3: { label: "Curator III", hint: "Save 50 outfits" },
  collector_t1: { label: "Collector I", hint: "Add 10 items" },
  collector_t2: { label: "Collector II", hint: "Add 30 items" },
  reviewer_t1: { label: "Reviewer I", hint: "Give 10 feedbacks" },
  reviewer_t2: { label: "Reviewer II", hint: "Give 50 feedbacks" },
  streak_7: { label: "Streak 7", hint: "7-day streak" },
  streak_30: { label: "Streak 30", hint: "30-day streak" },
  explorer: { label: "Explorer", hint: "Request 10 tips" },
};

export function BadgesGrid({ badges }: { badges: Badges | undefined }) {
  const unlocked = new Set(Object.keys(badges ?? {}));
  const allKeys = Object.keys(BADGE_META);

  return (
    <View style={styles.grid}>
      {allKeys.map((key) => {
        const meta = BADGE_META[key];
        const isUnlocked = unlocked.has(key);
        return (
          <View key={key} style={[styles.card, !isUnlocked && styles.locked]}>
            <Text style={styles.title}>
              {meta.label}{badges?.[key]?.tier ? ` • T${badges[key].tier}` : ""}
            </Text>
            <Text style={styles.hint}>{isUnlocked ? "Unlocked" : meta.hint}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: { width: "30%", padding: 10, borderRadius: 12, backgroundColor: "#111", borderWidth: 1, borderColor: "#333" },
  locked: { opacity: 0.45 },
  title: { color: "white", fontWeight: "600", marginBottom: 6 },
  hint: { color: "#aaa", fontSize: 12 },
});
