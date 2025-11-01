// src/screens/Onboarding/OnboardingResultsScreen.tsx
/**
 * Wardrobe Savvy — OnboardingResultsScreen
 * ----------------------------------------
 * - Consumes answers (from route params or AsyncStorage fallback)
 * - Builds a persona via analyzeOnboarding (rule-based; AI-ready later)
 * - Displays: Title, Summary, Quick Wins, Benefits
 * - Persists: ONBOARDING_COMPLETED flag + Firestore meta doc (if uid)
 * - CTA: Continue → AppTutorial
 *
 * Expects you have these files:
 *  - src/utils/analyzeOnboarding.ts          (export analyzeOnboarding)
 *  - src/utils/onboardingStorageKeys.ts      (export ONBOARDING_* keys)
 *  - src/types/onboarding.ts                 (OnboardingAnswers/OnboardingPersona)
 *  - src/screens/AppTutorialScreen.tsx       (nav route: 'AppTutorial')
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Pressable,
  Platform,
  ActivityIndicator,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";

import { analyzeOnboarding } from "../../utils/analyzeOnboarding";
import {
  ONBOARDING_ANSWERS_KEY,
  ONBOARDING_COMPLETED_KEY,
} from "../../utils/onboardingStorageKeys";
import type {
  OnboardingAnswers,
  OnboardingPersona,
  OnboardingDocument,
} from "../../types/onboarding";

/* ------------------------------ Optional Firebase ------------------------------ */
/**
 * If your firebase.ts exports { auth, db } you can keep this import.
 * If not, comment out the Firestore section below — the screen still works.
 */
let auth: any = null;
let db: any = null;
let setDoc: any = null;
let doc: any = null;

try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fb = require("../../firebase");
  auth = fb.auth;
  db = fb.db;
  ({ setDoc, doc } = require("firebase/firestore"));
} catch {
  // No Firebase available in this environment — proceed without server write
}

/* ---------------------------------- Analytics --------------------------------- */
/** Safe no-ops if you haven't implemented analytics yet. */
let analytics: any = {};
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  analytics = require("../../utils/analytics");
} catch {
  analytics = {
    onboarding_complete: () => {},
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
  good: "#16A34A",
};

type RootStackParamList = {
  OnboardingResults: { answers?: OnboardingAnswers } | undefined;
  AppTutorial: undefined;
  OnboardingQuestionnaire: undefined;
};

type ResultsRoute = RouteProp<RootStackParamList, "OnboardingResults">;

/* --------------------------------- Component --------------------------------- */

const OnboardingResultsScreen = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<ResultsRoute>();

  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<OnboardingAnswers | null>(route.params?.answers ?? null);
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

  // 2) Compute persona, persist flags/docs
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!answers) return;
      try {
        // Analyze (rule-based). Swap to AI later if you enable it.
        const { persona } = analyzeOnboarding(answers);
        if (!mounted) return;
        setPersona(persona);

        // Local completion flag (idempotent)
        await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, "true");

        // Firestore write (if available and authed)
        if (auth && db && setDoc && doc) {
          const uid = auth?.currentUser?.uid;
          if (uid) {
            const payload: OnboardingDocument = {
              version: answers.version ?? 1,
              completedAt: new Date(),
              persona,
              answers,
            };
            await setDoc(doc(db, "users", uid, "meta", "onboarding"), payload, { merge: true });
          }
        }

        // Analytics
        analytics.onboarding_results_view?.({ persona: persona.key });
        analytics.onboarding_complete?.({
          persona: persona.key,
          // If you also stored startedAt locally, you can compute duration here.
        });
      } catch (e) {
        // Keep UI functional; persona may be null (we’ll show a fallback)
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [answers]);

  const quickWins = useMemo(() => persona?.quickWins ?? [], [persona]);
  const benefits = useMemo(() => persona?.benefits ?? [], [persona]);

  const onContinue = () => {
    // Optional: if you want to present paywall first, call your paywall here, then:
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
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Heading */}
        <Text style={styles.kicker}>Your Style Plan</Text>
        <Text style={styles.title}>
          {persona?.title ?? "Personal Plan"}
        </Text>
        <Text style={styles.summary}>
          {persona?.summary ??
            "We’ve tailored a quick plan to help you get the most out of your wardrobe."}
        </Text>

        {/* Quick wins */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Do these first</Text>
          <View style={styles.card}>
            {(quickWins.length ? quickWins : fallbackQuickWins(answers)).map((line, i) => (
              <Row key={`${i}-${line}`} index={i} text={line} />
            ))}
          </View>
        </View>

        {/* Benefits */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>What you’ll get</Text>
          <View style={styles.benefitWrap}>
            {(benefits.length ? benefits : fallbackBenefits(answers)).map((b, i) => (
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
              We’ll lean {persona.colorPaletteHint.toLowerCase()} by default. You can change this anytime.
            </Text>
          </View>
        ) : null}

        {/* CTA buttons */}
        <View style={styles.ctaRow}>
          <Pressable onPress={onEditAnswers} style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}>
            <Text style={styles.secondaryText}>Edit answers</Text>
          </Pressable>

          <View style={{ width: 12 }} />

          <Pressable onPress={onContinue} style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}>
            <Text style={styles.primaryText}>Continue</Text>
          </Pressable>
        </View>

        {/* Footnote */}
        <Text style={styles.footnote}>
          We personalize suggestions using your answers. You’re in control and can update preferences anytime.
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

function fallbackQuickWins(a: OnboardingAnswers): string[] {
  const wins: string[] = [];
  wins.push("Add 10 core items (tops/bottoms/shoes) this week.");
  if (a.color_comfort === "Neutrals") {
    wins.push("Build a 3-color neutral capsule (black, white, navy).");
  } else {
    wins.push("Add 2 color pops you actually wear (tee, overshirt).");
  }
  if (a.week_context?.includes("Office")) {
    wins.push("Save a work-ready outfit combo to Favorites.");
  } else {
    wins.push("Save one go-to everyday outfit to Favorites.");
  }
  wins.push("Turn on daily outfit reminders in Settings.");
  return wins.slice(0, 5);
}

function fallbackBenefits(a: OnboardingAnswers): string[] {
  const hrs = Math.max(1, Math.min(10, a.time_spent_weekly ?? 3));
  return [
    `Save ~${Math.round(hrs / 2)} hrs/week deciding outfits`,
    "No-brainer looks for your week and trips",
    "Buy less, wear more of what you own",
  ];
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
    paddingBottom: 28,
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
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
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
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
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
    fontWeight: Platform.select({ ios: "600", android: "600", default: "600" }),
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
