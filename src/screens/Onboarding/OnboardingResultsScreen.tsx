// src/screens/Onboarding/OnboardingResultsScreen.tsx
/**
 * Wardrobe Savvy — OnboardingResultsScreen
 * ----------------------------------------
 * - Consumes answers (from route params or AsyncStorage fallback)
 * - Builds a persona via analyzeOnboarding (rule-based; AI-ready later)
 * - Displays: Title, Summary, Quick Wins, Benefits
 * - Persists (optional): Firestore onboarding doc if uid is present
 * - CTA: Continue → AppTutorial (DO NOT mark onboarding complete here)
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
  ActivityIndicator,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { analyzeOnboarding } from "../../utils/analyzeOnboarding.ts";
import {
  ONBOARDING_ANSWERS_KEY,
} from "../../utils/onboardingStorageKeys.ts";
import type {
  OnboardingAnswers,
  OnboardingPersona,
  OnboardingDocument,
} from "../../types/onboarding.ts";

/* ------------------------------ Optional Firebase ------------------------------ */
let auth: any = null;
let db: any = null;
let setDoc: any = null;
let doc: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fb = require("../../firebase.ts");
  auth = fb.auth;
  db = fb.db;
  ({ setDoc, doc } = require("firebase/firestore"));
} catch {
  // Firebase not available—screen still works without server write
}

/* ---------------------------------- Analytics --------------------------------- */
let analytics: any = {};
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  analytics = require("../../utils/analytics.ts");
} catch {
  analytics = {
    onboarding_results_view: () => {},
    onboarding_paywall_open: () => {},
  };
}

/* ---------------------------------- Branding ---------------------------------- */
const BRAND = {
  bg: "#FFFFFF",
  text: "#0F172A", // slate-900
  subtext: "rgba(15, 23, 42, 0.72)",
  primary: "#6B4EFF",
  hairline: "rgba(15, 23, 42, 0.10)",
  surface: "#FFFFFF",
};

type LocalStackParamList = {
  OnboardingResults: { answers?: OnboardingAnswers } | undefined;
  AppTutorial: undefined;
  OnboardingQuestionnaire: undefined;
};

type ResultsRoute = RouteProp<LocalStackParamList, "OnboardingResults">;

const OnboardingResultsScreen = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<ResultsRoute>();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<OnboardingAnswers | null>(
    route.params?.answers ?? null
  );
  const [persona, setPersona] = useState<OnboardingPersona | null>(null);

  // 1) Load answers if not passed via navigation
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!answers) {
          const raw = await AsyncStorage.getItem(ONBOARDING_ANSWERS_KEY);
          const parsed = raw ? (JSON.parse(raw) as OnboardingAnswers) : null;
          if (mounted) setAnswers(parsed);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2) Compute persona and optionally persist to Firestore
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!answers) {
        setLoading(false);
        return;
      }
      try {
        const { persona } = analyzeOnboarding(answers);
        if (!mounted) return;
        setPersona(persona);

        if (auth && db && setDoc && doc) {
          const uid = auth?.currentUser?.uid;
          if (uid) {
            const payload: OnboardingDocument = {
              version: answers.version ?? 1,
              completedAt: new Date(), // questionnaire completion time
              persona,
              answers,
            };
            await setDoc(
              doc(db, "users", uid, "meta", "onboarding"),
              payload,
              { merge: true }
            );
          }
        }

        analytics.onboarding_results_view?.({ persona: persona.key });
      } catch {
        // keep UI responsive even if analysis/persist fails
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [answers]);

  const quickWins = useMemo(
    () => persona?.quickWins ?? (answers ? fallbackQuickWins(answers) : []),
    [persona, answers]
  );
  const benefits = useMemo(
    () => persona?.benefits ?? (answers ? fallbackBenefits(answers) : []),
    [persona, answers]
  );

  const onContinue = () => {
    // If you later show a paywall, open it here, then navigate to tutorial.
    // analytics.onboarding_paywall_open?.({ from: 'results', persona: persona?.key });
    navigation.replace("AppTutorial");
  };

  const onEditAnswers = () => {
    navigation.replace("OnboardingQuestionnaire");
  };

  if (loading || !answers) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" color={BRAND.primary} />
        <Text style={styles.loadingText}>Personalizing your plan…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 28 + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Heading */}
        <Text style={styles.kicker}>Your Style Plan</Text>
        <Text style={styles.title}>{persona?.title ?? "Personal Plan"}</Text>
        <Text style={styles.summary}>
          {persona?.summary ??
            "Based on your answers, we’ve put together a simple plan to make getting dressed faster and more confident."}
        </Text>

        {/* Quick wins */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Do these first</Text>
          <View style={styles.card}>
            {quickWins.map((line, i) => (
              <Row key={`${i}-${line}`} index={i} text={line} />
            ))}
          </View>
        </View>

        {/* Benefits */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>What you’ll get</Text>
          <View style={styles.benefitWrap}>
            {benefits.map((b, i) => (
              <View key={`${i}-${b}`} style={styles.benefitPill}>
                <Text style={styles.benefitText}>{b}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Persona palette hint */}
        {persona?.colorPaletteHint ? (
          <View style={styles.paletteHint}>
            <Text style={styles.paletteTitle}>Suggested palette</Text>
            <Text style={styles.paletteBody}>
              We’ll lean {persona.colorPaletteHint.toLowerCase()} by default.
              You can change this anytime.
            </Text>
          </View>
        ) : null}

        {/* CTA buttons */}
        <View style={styles.ctaRow}>
          <Pressable
            onPress={onEditAnswers}
            style={({ pressed }) => [
              styles.secondaryBtn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Edit answers"
          >
            <Text style={styles.secondaryText}>Edit answers</Text>
          </Pressable>

          <View style={{ width: 12 }} />

          <Pressable
            onPress={onContinue}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Continue to tutorial"
          >
            <Text style={styles.primaryText}>Continue</Text>
          </Pressable>
        </View>

        {/* Footnote */}
        <Text style={styles.footnote}>
          We personalize suggestions using your answers. You’re in control and
          can update preferences anytime.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

export default OnboardingResultsScreen;

/* --------------------------------- Subviews --------------------------------- */

function Row({ index, text }: { index: number; text: string }) {
  return (
    <View style={styles.row}>
      <Badge index={index} />
      <Text style={styles.rowText}>{text}</Text>
    </View>
  );
}

function Badge({ index }: { index: number }) {
  const n = index + 1;
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{n}</Text>
    </View>
  );
}

/* ---------------------------------- Helpers --------------------------------- */

/**
 * Fallback quick wins for when persona.quickWins is empty.
 * Uses the new 8-question onboarding answers:
 * - goal_primary
 * - pain_point
 * - color_comfort
 * - wardrobe_size
 * - plan_frequency
 * - notif_preference
 */
function fallbackQuickWins(a: OnboardingAnswers): string[] {
  const wins: string[] = [];

  const goal = (a.goal_primary ?? "").toString();
  const pain = (a.pain_point ?? "").toString();
  const colorComfort = a.color_comfort;
  const wardrobeSize = (a.wardrobe_size ?? "").toString();
  const planFrequency = (a.plan_frequency ?? "").toString();
  const notifPref = (a.notif_preference ?? "").toString();

  // 1) Goal-based quick win
  if (goal.includes("put-together")) {
    wins.push(
      "Save 2–3 ‘default’ everyday outfits to Favorites so you can get dressed on autopilot."
    );
  } else if (goal.includes("work/pro")) {
    wins.push(
      "Build 3 go-to work outfits and favorite them so you’re never scrambling before meetings."
    );
  } else if (goal.includes("photos") || goal.includes("social media")) {
    wins.push(
      "Create 2 ‘photo-ready’ outfits you feel confident in and save them as your social looks."
    );
  } else if (
    goal.toLowerCase().includes("date") ||
    goal.toLowerCase().includes("glow up")
  ) {
    wins.push(
      "Plan 2 outfits you’d happily wear on dates or nights out and favorite them."
    );
  } else if (goal) {
    wins.push(
      "Generate a few outfits from your current wardrobe and favorite the ones that feel most like you."
    );
  }

  // 2) Pain-based quick win
  const painLower = pain.toLowerCase();
  if (painLower.includes("nothing") || painLower.includes("goes together")) {
    wins.push(
      "Let Wardrobe Savvy suggest 3–5 outfits from items you already own and screenshot or favorite your top 2."
    );
  } else if (
    painLower.includes("don’t know") ||
    painLower.includes("don't know") ||
    painLower.includes("looks good")
  ) {
    wins.push(
      "Use suggested outfits to notice which fits and colors you like on yourself, then repeat those patterns."
    );
  } else if (painLower.includes("takes too long") || painLower.includes("long")) {
    wins.push(
      "Set up one ‘default’ outfit for your main context (work, casual, or social) so you always have a fast option."
    );
  } else if (
    painLower.includes("overdressed") ||
    painLower.includes("underdressed")
  ) {
    wins.push(
      "Create a safe smart-casual outfit formula you can tweak slightly up or down depending on the event."
    );
  } else if (painLower.includes("tell me what to wear")) {
    wins.push(
      "Each morning, open the app and commit to wearing the first outfit that feels good instead of overthinking."
    );
  }

  // 3) Color comfort quick win
  if (isNeutralsComfort(colorComfort)) {
    wins.push(
      "Lock in a 3-color base palette (e.g., black, white, navy) and keep most outfits inside that range this week."
    );
  } else if (
    colorComfort &&
    String(colorComfort).toLowerCase().includes("some color")
  ) {
    wins.push(
      "Add 1–2 accent colors (like a tee or sneakers) to your usual neutrals instead of overhauling your whole wardrobe."
    );
  } else if (colorComfort) {
    wins.push(
      "Pick one bold color you love and build 2 outfits around it so it becomes part of your regular rotation."
    );
  }

  // 4) Wardrobe size quick win
  const wardrobeLower = wardrobeSize.toLowerCase();
  if (wardrobeLower.includes("too much")) {
    wins.push(
      "Pull out 5 items you never reach for and put them in a donate or ‘trial separation’ bag."
    );
  } else if (wardrobeLower.includes("too little")) {
    wins.push(
      "Identify 1–2 missing basics (like jeans, a clean white tee, or versatile sneakers) to prioritize next."
    );
  } else if (wardrobeLower.includes("just right")) {
    wins.push(
      "Focus this week on combining what you already own—no new shopping required."
    );
  }

  // 5) Planning / notifications quick win
  if (notifPref === "Yes" || planFrequency) {
    wins.push(
      "Pick a recurring time (like Sunday night) to open Wardrobe Savvy and plan outfits for your main days."
    );
  }

  // Safety: if nothing made it through (edge case), add one generic win
  if (!wins.length) {
    wins.push(
      "Save 3 go-to outfits to Favorites so you always have something ready to wear."
    );
  }

  return wins.slice(0, 5);
}

/**
 * Fallback benefits for when persona.benefits is empty.
 * Uses new onboarding signals instead of the old time_spent_weekly slider.
 */
function fallbackBenefits(a: OnboardingAnswers): string[] {
  const benefits: string[] = [];

  const goal = (a.goal_primary ?? "").toString();
  const planFrequency = (a.plan_frequency ?? "").toString();
  const wardrobeSize = (a.wardrobe_size ?? "").toString();

  // 1) Time-saving benefit tied to planning frequency
  let timePhrase = "your week";
  if (planFrequency === "Daily") {
    timePhrase = "your mornings";
  } else if (planFrequency === "Workdays") {
    timePhrase = "your work mornings";
  } else if (planFrequency === "Weekends") {
    timePhrase = "your weekends";
  } else if (planFrequency === "Trips / events only") {
    timePhrase = "your trips and events";
  }

  benefits.push(
    `Save 5–10 minutes on ${timePhrase} by having outfits pre-planned instead of scrambling last minute.`
  );

  // 2) Goal-based benefit
  if (goal.includes("put-together") || goal.includes("work/pro")) {
    benefits.push(
      "Look noticeably more put-together in your main environment without buying a whole new wardrobe."
    );
  } else if (goal.includes("photos") || goal.includes("social")) {
    benefits.push(
      "Feel more confident in photos and social settings because your outfits were chosen to flatter you on purpose."
    );
  } else if (
    goal.toLowerCase().includes("date") ||
    goal.toLowerCase().includes("glow up")
  ) {
    benefits.push(
      "Show up to dates and social events in outfits that actually match the vibe you want to project."
    );
  } else if (goal) {
    benefits.push(
      "Stop second-guessing your outfits and let Wardrobe Savvy handle most of the decision-making for you."
    );
  } else {
    benefits.push(
      "Turn getting dressed from a daily headache into something quick and predictable."
    );
  }

  // 3) Wardrobe / shopping benefit
  const wardLower = wardrobeSize.toLowerCase();
  if (wardLower.includes("too much")) {
    benefits.push(
      "Reduce closet overwhelm by wearing a smaller set of pieces that actually work together."
    );
  } else if (wardLower.includes("too little")) {
    benefits.push(
      "Spot the 1–2 highest-impact additions that would unlock dozens of new outfit combinations."
    );
  } else {
    benefits.push(
      "Buy less but better by seeing what you truly need instead of impulse-shopping duplicates."
    );
  }

  return benefits.slice(0, 3);
}

/**
 * Helper: detect if user's color comfort is essentially “neutrals”.
 * Supports both old and new option strings.
 */
function isNeutralsComfort(colorComfort: OnboardingAnswers["color_comfort"]): boolean {
  if (!colorComfort) return false;
  const v = String(colorComfort).toLowerCase();
  return (
    v === "neutrals" ||
    v.includes("mostly neutrals") ||
    v.includes("neutrals (black") // loose check in case of minor copy edits
  );
}

/* ---------------------------------- Styles ---------------------------------- */

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BRAND.bg,
  },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },

  center: {
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 12,
    color: BRAND.subtext,
  },

  kicker: {
    fontSize: 12,
    color: BRAND.subtext,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    color: BRAND.text,
    fontWeight: Platform.select({
      ios: "700",
      android: "700",
      default: "700",
    }),
  },
  summary: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: BRAND.subtext,
  },

  section: {
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 16,
    color: BRAND.text,
    fontWeight: Platform.select({
      ios: "700",
      android: "700",
      default: "700",
    }),
    marginBottom: 10,
  },

  card: {
    backgroundColor: BRAND.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.hairline,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
  },
  rowText: {
    flex: 1,
    fontSize: 15,
    color: BRAND.text,
  },
  badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: `${BRAND.primary}1A`, // ~10%
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: BRAND.primary,
  },

  benefitWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  benefitPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: `${BRAND.primary}12`,
    marginRight: 8,
    marginBottom: 8,
  },
  benefitText: {
    fontSize: 13,
    color: BRAND.text,
  },

  paletteHint: {
    marginTop: 18,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.hairline,
    backgroundColor: BRAND.surface,
  },
  paletteTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: BRAND.text,
    marginBottom: 4,
  },
  paletteBody: {
    fontSize: 13,
    color: BRAND.subtext,
  },

  ctaRow: {
    marginTop: 24,
    flexDirection: "row",
    alignItems: "center",
  },
  primaryBtn: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    backgroundColor: BRAND.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: Platform.select({
      ios: 0.12,
      android: 0.2,
      default: 0.12,
    }) as number,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  primaryText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: Platform.select({
      ios: "700",
      android: "700",
      default: "700",
    }),
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    width: 120,
    height: 50,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BRAND.hairline,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND.surface,
  },
  secondaryText: {
    color: BRAND.text,
    fontSize: 15,
    fontWeight: Platform.select({
      ios: "600",
      android: "600",
      default: "600",
    }),
  },

  footnote: {
    marginTop: 14,
    fontSize: 12,
    color: BRAND.subtext,
  },

  pressed: {
    opacity: 0.92,
  },
});
