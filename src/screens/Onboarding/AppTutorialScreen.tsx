// src/screens/Onboarding/AppTutorialScreen.tsx
/**
 * Wardrobe Savvy — AppTutorialScreen
 * ----------------------------------
 * A 5-slide, horizontal, swipeable tutorial shown after onboarding results.
 * Teaches users how to use the app (add items → get outfits → save & plan → insights → notifications),
 * and then routes to your paywall or main app.
 *
 * Persists a local "tutorial completed" flag so you don't show it again.
 *
 * Routes it uses:
 *  - "Paywall" (optional; if missing, falls back to "Main")
 *  - "Main"   (e.g., your main tab navigator)
 *
 * Local keys:
 *  - ONBOARDING_TUTORIAL_COMPLETED_KEY from src/utils/onboardingStorageKeys.ts
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  Pressable,
  Dimensions,
  Platform,
  StatusBar,
  ViewToken,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation } from "@react-navigation/native";

import { ONBOARDING_TUTORIAL_COMPLETED_KEY } from "../../utils/onboardingStorageKeys";

/* --------------------------------- Branding -------------------------------- */
const BRAND = {
  bg: "#FFFFFF",
  text: "#0F172A",          // slate-900
  subtext: "rgba(15, 23, 42, 0.72)",
  primary: "#6B4EFF",       // brand accent
  hairline: "rgba(15, 23, 42, 0.10)",
  surface: "#FFFFFF",
};

const { width: SCREEN_W } = Dimensions.get("window");
const PAGE_W = SCREEN_W;

/* --------------------------------- Analytics -------------------------------- */
/** Optional analytics shim */
let analytics: any = {};
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  analytics = require("../../utils/analytics");
} catch {
  analytics = {
    tutorial_view: () => {},
    tutorial_complete: () => {},
    tutorial_step_view: () => {},
  };
}

/* ---------------------------------- Slides ---------------------------------- */
/** Keep copy tight and actionable. */
const SLIDES: Array<{
  key: string;
  title: string;
  subtitle: string;
  bullets?: string[];
  // In a future pass, swap emoji for require(".../image.png")
  emoji?: string;
  ctaHint?: string;
}> = [
  {
    key: "add",
    title: "Add your wardrobe items",
    subtitle:
      "Snap or upload photos. We auto-detect category & color — you can edit before saving.",
    bullets: [
      "Tap ➕ Add Item on Home",
      "Confirm category & color",
      "Save to your closet",
    ],
    emoji: "🧥",
  },
  {
    key: "match",
    title: "Get smart outfit suggestions",
    subtitle:
      "Tell us the occasion and weather. We pick items that go together, with a reason why.",
    bullets: [
      "Open Outfit Suggestions",
      "Pick occasion & weather",
      "See why we recommended it",
    ],
    emoji: "🤖",
  },
  {
    key: "save",
    title: "Favorite and plan your looks",
    subtitle:
      "Like an outfit? Save it to Favorites or add it to your calendar for a specific day.",
    bullets: [
      "Tap ★ to save to Favorites",
      "Add to Calendar for events",
      "Share or duplicate looks",
    ],
    emoji: "⭐",
  },
  {
    key: "insights",
    title: "See insights, shop smarter",
    subtitle:
      "Find your most-worn and underused pieces. Fill gaps with smart suggestions.",
    bullets: [
      "Open Insights to review usage",
      "Identify underused items",
      "Spot gaps before you shop",
    ],
    emoji: "📊",
  },
  {
    key: "notify",
    title: "Turn on daily outfit reminders",
    subtitle:
      "Get a gentle nudge each morning based on your style, weather, and plans.",
    bullets: [
      "Enable notifications in Settings",
      "Pick your reminder time",
      "Never scramble again",
    ],
    emoji: "🔔",
    ctaHint: "Let’s finish",
  },
];

/* -------------------------------- Component -------------------------------- */

const AppTutorialScreen = () => {
  const navigation = useNavigation<any>();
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
      finish();
    } else {
      goTo(Math.min(index + 1, total - 1));
    }
  }, [index, total, isLast, goTo]);

  const back = useCallback(() => {
    if (isFirst) return;
    goTo(Math.max(index - 1, 0));
  }, [index, isFirst, goTo]);

  const skip = useCallback(() => {
    finish();
  }, []);

  const finish = useCallback(async () => {
    try {
      await AsyncStorage.setItem(ONBOARDING_TUTORIAL_COMPLETED_KEY, "true");
      analytics.tutorial_complete?.({});
    } catch {}
    // If you have a paywall, try it first; otherwise go to main.
    try {
      navigation.replace("Paywall");
    } catch {
      navigation.replace("Main");
    }
  }, [navigation]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle={Platform.select({ ios: "dark-content", android: "dark-content" })} />

      {/* Header: Skip */}
      <View style={styles.header}>
        <Pressable onPress={skip} hitSlop={HIT} style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}>
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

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
      <View style={styles.footer}>
        <Pressable
          onPress={back}
          disabled={isFirst}
          hitSlop={HIT}
          style={({ pressed }) => [
            styles.secondaryBtn,
            isFirst && styles.secondaryDisabled,
            pressed && !isFirst && styles.pressed,
          ]}
          accessibilityState={{ disabled: isFirst }}
        >
          <Text style={[styles.secondaryText, isFirst && styles.secondaryTextDisabled]}>
            Back
          </Text>
        </Pressable>

        <View style={{ width: 12 }} />

        <Pressable
          onPress={next}
          hitSlop={HIT}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
        >
          <Text style={styles.primaryText}>{isLast ? "Finish" : "Next"}</Text>
        </Pressable>
      </View>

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

/* -------------------------------- Subviews --------------------------------- */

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
    <View style={styles.dotsRow} accessibilityRole="progressbar" accessibilityValue={{ now: index + 1, min: 1, max: total }}>
      {Array.from({ length: total }).map((_, i) => {
        const active = i === index;
        return <View key={i} style={[styles.dot, active ? styles.dotActive : styles.dotInactive]} />;
      })}
    </View>
  );
}

/* ---------------------------------- Styles --------------------------------- */

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BRAND.bg,
  },

  header: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
    alignItems: "flex-end",
  },
  skipBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 999,
  },
  skipText: {
    fontSize: 15,
    fontWeight: Platform.select({ ios: "600", android: "600", default: "600" }),
    color: BRAND.subtext,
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
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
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
    shadowOpacity: Platform.select({ ios: 0.12, android: 0.2, default: 0.12 }),
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  primaryText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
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
    fontWeight: Platform.select({ ios: "600", android: "600", default: "600" }),
  },
  secondaryTextDisabled: {
    color: "rgba(15,23,42,0.35)",
  },

  pressed: {
    opacity: 0.9,
  },

  progressHint: {
    marginTop: 6,
    alignItems: "center",
    paddingBottom: Platform.select({ ios: 8, android: 12, default: 8 }),
  },
  progressText: {
    fontSize: 12,
    color: BRAND.subtext,
  },
});
