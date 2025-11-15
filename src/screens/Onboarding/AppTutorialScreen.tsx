// src/screens/Onboarding/AppTutorialScreen.tsx
/**
 * Wardrobe Savvy — AppTutorialScreen
 * ----------------------------------
 * A swipeable tutorial shown after onboarding results.
 * Now includes an “XP & Badges” slide and creates users/{uid} on finish.
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Dimensions,
  Platform,
  StatusBar,
  ViewToken,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import { useNavigation } from "@react-navigation/native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import {
  ONBOARDING_TUTORIAL_COMPLETED_KEY,
  ONBOARDING_COMPLETED_KEY,
} from "../../utils/onboardingStorageKeys";

// ✅ ensure profile exists + give a tiny welcome XP bump
import { ensureProfile } from "../../utils/ensureProfile";
import { awardXp } from "../../utils/awardXp";

// ---- Branding ----
const BRAND = {
  bg: "#FFFFFF",
  text: "#0F172A",
  subtext: "rgba(15, 23, 42, 0.72)",
  primary: "#6B4EFF",
  hairline: "rgba(15, 23, 42, 0.10)",
  surface: "#FFFFFF",
};

const { width: SCREEN_W } = Dimensions.get("window");
const PAGE_W = SCREEN_W;

// ---- Optional analytics shim (safe if missing) ----
let analytics: any = {};
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  analytics = require("../../utils/analytics.ts");
} catch {
  analytics = {
    tutorial_view: () => {},
    tutorial_complete: () => {},
    tutorial_step_view: () => {},
  };
}

// ---- Slides ----
const SLIDES: Array<{
  key: string;
  title: string;
  subtitle: string;
  bullets?: string[];
  emoji?: string;
  ctaHint?: string;
}> = [
  {
    key: "add",
    title: "Add your wardrobe items",
    subtitle:
      "Snap or upload photos. We auto-detect category & color — you can edit before saving.",
    bullets: ["Tap ➕ Add Item on Home", "Confirm category & color", "Save to your closet"],
    emoji: "🧥",
  },
  {
    key: "match",
    title: "Get smart outfit suggestions",
    subtitle:
      "Tell us the occasion and weather. We pick items that go together, with a reason why.",
    bullets: ["Open Outfit Suggestions", "Pick occasion & weather", "See why we recommended it"],
    emoji: "🤖",
  },
  {
    key: "save",
    title: "Favorite and plan your looks",
    subtitle:
      "Like an outfit? Save it to Favorites or add it to your calendar for a specific day.",
    bullets: ["Tap ★ to save to Favorites", "Add to Calendar for events", "Share or duplicate looks"],
    emoji: "⭐",
  },
  {
    key: "insights",
    title: "See insights, shop smarter",
    subtitle:
      "Find your most-worn and underused pieces. Fill gaps with smart suggestions.",
    bullets: ["Open Insights to review usage", "Identify underused items", "Spot gaps before you shop"],
    emoji: "📊",
  },
  // ✅ New slide about XP & Badges
  {
    key: "xp",
    title: "Earn XP. Level up. Unlock badges.",
    subtitle:
      "Get XP for actions and daily streaks. Level up as you go and collect badges.",
    bullets: ["Add items (+20 XP)", "Save outfits (+30 XP)", "Use tips (+15 XP)", "Keep your daily streak"],
    emoji: "🏅",
  },
  {
    key: "notify",
    title: "Turn on daily outfit reminders",
    subtitle:
      "Get a gentle nudge each morning based on your style, weather, and plans.",
    bullets: ["Enable notifications in Settings", "Pick your reminder time", "Never scramble again"],
    emoji: "🔔",
    ctaHint: "Let’s finish",
  },
];

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

// ✅ Accept onFinish so the parent (App.tsx) can close the onboarding stack
type Props = { onFinish?: () => void };

const AppTutorialScreen: React.FC<Props> = ({ onFinish }) => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const flatRef = useRef<FlatList>(null);

  const [index, setIndex] = useState(0);
  const total = SLIDES.length;
  const isLast = index === total - 1;
  const isFirst = index === 0;

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<ViewToken> }) => {
      if (!viewableItems?.length) return;
      const i = viewableItems[0]?.index ?? 0;
      if (Number.isFinite(i)) {
        setIndex(i);
        analytics.tutorial_step_view?.({ step: i, key: SLIDES[i]?.key });
      }
    }
  ).current;

  const viewabilityConfig = useMemo(
    () => ({ itemVisiblePercentThreshold: 60 }),
    []
  );

  const goTo = useCallback((i: number) => {
    flatRef.current?.scrollToIndex({ index: i, animated: true });
  }, []);

  const next = useCallback(() => {
    if (isLast) {
      finishTo("subscribe");
    } else {
      goTo(Math.min(index + 1, total - 1));
    }
  }, [index, total, isLast, goTo]);

  const back = useCallback(() => {
    if (isFirst) return;
    goTo(Math.max(index - 1, 0));
  }, [index, isFirst, goTo]);

  const deepLinkTo = useCallback((routeKey: "subscribe" | "profile") => {
    const url = Linking.createURL(routeKey);
    // Small delay lets the parent switch to the root stack before we open the link
    setTimeout(() => {
      Linking.openURL(url).catch(() => {
        // Best-effort fallback
      });
    }, 150);
  }, []);

  const persistTutorialFlags = useCallback(async () => {
    await AsyncStorage.multiSet([
      [ONBOARDING_TUTORIAL_COMPLETED_KEY, "true"],
      [ONBOARDING_COMPLETED_KEY, "true"],
    ]);
  }, []);

  const createProfileAndWelcomeXp = useCallback(async () => {
    try {
      await ensureProfile();
      // Use an existing XP type to grant a tiny welcome bump.
      // If you later add an "onboarding" type server-side, swap it here.
      await awardXp("feedback", { reason: "completed_tutorial" });
    } catch {
      // Non-fatal
    }
  }, []);

  const finishCore = useCallback(async () => {
    try {
      await persistTutorialFlags();
      analytics.tutorial_complete?.({});
    } catch {}
    try {
      // Ensure users/{uid} exists and give a tiny welcome XP bump
      await createProfileAndWelcomeXp();
    } catch {}
    try {
      onFinish?.(); // collapse onboarding stack
    } catch {}
  }, [createProfileAndWelcomeXp, onFinish, persistTutorialFlags]);

  const finishTo = useCallback(
    async (target: "subscribe" | "profile") => {
      await finishCore();
      deepLinkTo(target);
    },
    [deepLinkTo, finishCore]
  );

  const skip = useCallback(() => finishTo("subscribe"), [finishTo]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar
        barStyle={Platform.select({ ios: "dark-content", android: "dark-content" }) as any}
      />

      {/* Top-right Skip anchored inside the safe area */}
      <Pressable
        onPress={skip}
        hitSlop={HIT}
        style={({ pressed }) => [
          styles.skipBtn,
          { top: insets.top + 8 },
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Skip tutorial"
      >
        <Text style={styles.skipText}>Skip</Text>
      </Pressable>

      {/* Slides */}
      <FlatList
        ref={flatRef}
        data={SLIDES}
        keyExtractor={(it) => it.key}
        renderItem={({ item }) => <Slide item={item} />}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={PAGE_W}
        decelerationRate="fast"
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        getItemLayout={(_, i) => ({ length: PAGE_W, offset: PAGE_W * i, index: i })}
      />

      {/* Dots */}
      <Dots index={index} total={total} />

      {/* Footer CTAs */}
      <View style={[styles.footer, { paddingBottom: Math.max(10, insets.bottom) }]}>
        <Pressable
          onPress={back}
          disabled={isFirst}
          hitSlop={HIT}
          style={({ pressed }) => [
            styles.secondaryBtn,
            isFirst && styles.secondaryDisabled,
            pressed && !isFirst && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          accessibilityState={{ disabled: isFirst }}
        >
          <Text
            style={[
              styles.secondaryText,
              isFirst && styles.secondaryTextDisabled,
            ]}
          >
            Back
          </Text>
        </Pressable>

        <View style={{ width: 12 }} />

        <Pressable
          onPress={() => (isLast ? finishTo("subscribe") : next())}
          hitSlop={HIT}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={isLast ? "Finish tutorial" : "Next slide"}
        >
          <Text style={styles.primaryText}>{isLast ? "Finish" : "Next"}</Text>
        </Pressable>
      </View>

      {/* Extra last-step shortcut: go straight to Profile & Badges */}
      {isLast ? (
        <View style={styles.profileShortcutWrap}>
          <Pressable
            onPress={() => finishTo("profile")}
            hitSlop={HIT}
            accessibilityRole="button"
            accessibilityLabel="See my Profile & Badges"
          >
            <Text style={styles.profileShortcutText}>See my Profile & Badges</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Progress hint */}
      <View style={styles.progressHint}>
        <Text style={styles.progressText}>
          {index + 1} / {total}
        </Text>
      </View>
    </SafeAreaView>
  );
};

export default AppTutorialScreen;

/* ----------------------------- Subcomponents ------------------------------ */

function Slide({
  item,
}: {
  item: {
    title: string;
    subtitle: string;
    bullets?: string[];
    emoji?: string;
    ctaHint?: string;
  };
}) {
  return (
    <View style={styles.slide}>
      <View style={styles.emojiWrap}>
        <Text style={styles.emoji}>{item.emoji ?? "👗"}</Text>
      </View>

      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.subtitle}>{item.subtitle}</Text>

      {item.bullets?.length ? (
        <View style={styles.bullets}>
          {item.bullets.map((b, i) => (
            <View key={`${i}-${b}`} style={styles.bulletRow}>
              <View style={styles.bulletDot} />
              <Text style={styles.bulletText}>{b}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {item.ctaHint ? <Text style={styles.ctaHint}>{item.ctaHint}</Text> : null}
    </View>
  );
}

function Dots({ index, total }: { index: number; total: number }) {
  return (
    <View
      style={styles.dotsRow}
      accessibilityRole="progressbar"
      accessibilityValue={{ now: index + 1, min: 1, max: total }}
    >
      {Array.from({ length: total }).map((_, i) => {
        const active = i === index;
        return (
          <View
            key={i}
            style={[styles.dot, active ? styles.dotActive : styles.dotInactive]}
          />
        );
      })}
    </View>
  );
}

/* ---------------------------------- Styles --------------------------------- */

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BRAND.bg,
  },

  // Absolute, inside-safe-area Skip
  skipBtn: {
    position: "absolute",
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    zIndex: 20,
    elevation: 6,
    backgroundColor: "rgba(0,0,0,0.75)",
  },
  skipText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#fff",
  },

  slide: {
    width: PAGE_W,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  emojiWrap: {
    alignItems: "center",
    marginTop: 8,
  },
  emoji: {
    fontSize: 64,
  },
  title: {
    marginTop: 14,
    fontSize: 24,
    lineHeight: 30,
    color: BRAND.text,
    fontWeight: "700",
    textAlign: "center",
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: BRAND.subtext,
    textAlign: "center",
  },
  bullets: {
    marginTop: 14,
    paddingHorizontal: 6,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
  },
  bulletDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND.primary,
    marginRight: 10,
  },
  bulletText: {
    flex: 1,
    fontSize: 15,
    color: BRAND.text,
  },
  ctaHint: {
    marginTop: 10,
    textAlign: "center",
    fontSize: 13,
    color: BRAND.subtext,
  },

  dotsRow: {
    flexDirection: "row",
    justifyContent: "center",
    paddingVertical: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 4,
  },
  dotInactive: {
    backgroundColor: "rgba(15, 23, 42, 0.15)",
  },
  dotActive: {
    backgroundColor: BRAND.primary,
  },

  footer: {
    marginTop: 6,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
  },
  primaryBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: BRAND.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: Platform.select({ ios: 0.12, android: 0.2, default: 0.12 }) as number,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  primaryText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    width: 96,
    height: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.hairline,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND.surface,
  },
  secondaryDisabled: {
    opacity: 0.45,
  },
  secondaryText: {
    color: BRAND.text,
    fontSize: 15,
    fontWeight: "600",
  },
  secondaryTextDisabled: {
    color: "rgba(15,23,42,0.35)",
  },

  pressed: {
    opacity: 0.9,
  },

  profileShortcutWrap: {
    alignItems: "center",
    paddingTop: 8,
  },
  profileShortcutText: {
    fontSize: 14,
    fontWeight: "700",
    color: BRAND.primary,
    textDecorationLine: "underline",
  },

  progressHint: {
    marginTop: 6,
    alignItems: "center",
    paddingBottom: Platform.select({ ios: 8, android: 12, default: 8 }) as number,
  },
  progressText: {
    fontSize: 12,
    color: BRAND.subtext,
  },
});
