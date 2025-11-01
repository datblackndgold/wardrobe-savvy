// src/screens/Onboarding/OnboardingQuestionnaireScreen.tsx
/**
 * Wardrobe Savvy — OnboardingQuestionnaireScreen
 * ----------------------------------------------
 * - Renders the 23-question invested onboarding flow
 * - Persists answers + step with usePersistedAnswers()
 * - Auto-advances on single/chips answers (configurable)
 * - Validates per-question; disables Next until valid when required
 * - On last step, marks completed and navigates to OnboardingResults
 *
 * Navigation target after completion:
 *   navigation.replace('OnboardingResults', { answers })
 *
 * Dependencies:
 *  - src/hooks/usePersistedAnswers.ts
 *  - src/components/onboarding/ProgressHeader.tsx
 *  - src/components/onboarding/QuestionCard.tsx
 *  - src/utils/onboardingQuestions.ts
 *  - (optional) src/utils/analytics.ts (safe no-op fallback below)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from "react-native";
import { useNavigation } from "@react-navigation/native";

import ProgressHeader from "../../components/onboarding/ProgressHeader";
import QuestionCard from "../../components/onboarding/QuestionCard";
import questions, { ONBOARDING_TOTAL_QUESTIONS } from "../../utils/onboardingQuestions";
import usePersistedAnswers from "../../hooks/usePersistedAnswers";
import type { Question } from "../../types/onboarding";

/* --------------------------------- Analytics -------------------------------- */
/** If you haven’t implemented analytics yet, these no-ops prevent errors. */
let analytics: any = {};
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  analytics = require("../../utils/analytics");
} catch {
  analytics = {
    onboarding_start: () => {},
    onboarding_step_view: () => {},
    onboarding_step_answer: () => {},
  };
}

/* --------------------------------- Branding -------------------------------- */
const BRAND = {
  bg: "#FFFFFF",
  text: "#0F172A", // slate-900
  subtext: "rgba(15, 23, 42, 0.7)",
  primary: "#6B4EFF",
  hairline: "rgba(15, 23, 42, 0.10)",
  surface: "#FFFFFF",
};

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

/* ------------------------------- Screen Component --------------------------- */

const OnboardingQuestionnaireScreen = () => {
  const navigation = useNavigation<any>();

  const {
    answers,
    step,
    progress,
    isFirstStep,
    isLastStep,
    updateAnswer,
    next,
    back,
    markStartedIfNeeded,
    markCompleted,
    total,
  } = usePersistedAnswers({ totalQuestions: ONBOARDING_TOTAL_QUESTIONS });

  // Local validity per-step to control Next button
  const [isValid, setIsValid] = useState<boolean>(false);

  // Prevent double taps on auto-advance
  const advanceLockRef = useRef<boolean>(false);

  // On first mount, mark started (for timing analytics)
  useEffect(() => {
    markStartedIfNeeded();
    analytics.onboarding_start?.({ version: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fire "step_view" analytics when step changes
  useEffect(() => {
    const q = questions[step];
    if (q) {
      analytics.onboarding_step_view?.({ step, id: q.id, type: q.type });
    }
  }, [step]);

  // Current question memo
  const q: Question | undefined = useMemo(() => questions[step], [step]);

  // When question changes, recompute validity based on current value
  useEffect(() => {
    if (!q) return;
    // Let QuestionCard compute validity via onValidityChange on first render
    // but also set a conservative default (non-required considered valid).
    setIsValid(!q.required);
  }, [q]);

  // Handle answer change from QuestionCard
  const handleChange = useCallback(
    (val: any) => {
      if (!q) return;
      updateAnswer(q.id, val);
      analytics.onboarding_step_answer?.({
        id: q.id,
        type: q.type,
        value_kind:
          q.type === "shortText"
            ? "text"
            : q.type === "slider"
            ? "number"
            : Array.isArray(val)
            ? "multi"
            : "single",
      });

      // Auto-advance on single & chips
      if ((q.type === "single" && val) || (q.type === "chips" && Array.isArray(val) && val.length > 0)) {
        // Give a small delay for visual feedback
        if (!isLastStep && !advanceLockRef.current) {
          advanceLockRef.current = true;
          setTimeout(() => {
            next();
            advanceLockRef.current = false;
          }, 160);
        }
      }
    },
    [q, next, isLastStep, updateAnswer]
  );

  // Handle validity changes from QuestionCard
  const handleValidity = useCallback((ok: boolean) => setIsValid(ok), []);

  // Next button handler
  const onNext = useCallback(() => {
    if (!q) return;
    if (isLastStep) {
      // Finalize & go to results
      markCompleted().finally(() => {
        navigation.replace("OnboardingResults", { answers });
      });
    } else {
      next();
    }
  }, [q, isLastStep, next, markCompleted, navigation, answers]);

  // Back button
  const onBack = useCallback(() => {
    if (isFirstStep) {
      // If you prefer to prevent leaving onboarding, just return here.
      // Otherwise, allow going back to previous screen if exists:
      try {
        // @ts-ignore
        if (navigation.canGoBack?.()) navigation.goBack();
      } catch {
        // no-op
      }
    } else {
      back();
    }
  }, [back, isFirstStep, navigation]);

  // Optional Skip (takes users out of onboarding entirely)
  const onSkip = useCallback(() => {
    // You can choose to navigate to AppTutorial directly,
    // or Main — here we keep users in the happy path:
    navigation.replace("OnboardingResults", { answers });
  }, [navigation, answers]);

  if (!q) {
    // Safety guard (shouldn’t happen)
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: "center", alignItems: "center" }]}>
        <Text style={{ color: BRAND.text }}>Loading…</Text>
      </SafeAreaView>
    );
  }

  // Button label adapts on last step
  const nextLabel = isLastStep ? "See my style plan" : "Next";

  return (
    <SafeAreaView style={styles.safe}>
      <ProgressHeader
        stepIndex={step}
        total={total}
        onBack={onBack}
        onSkip={onSkip}
        showPercent
        title="Let's personalize your style"
        thickBar={false}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.select({ ios: "padding", android: undefined })}
        keyboardVerticalOffset={Platform.select({ ios: 12, android: 0 })}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.cardWrap}>
            <QuestionCard
              question={q}
              value={(answers as any)[q.id]}
              onChange={handleChange}
              onValidityChange={handleValidity}
              autofocus={q.type === "shortText"}
            />
          </View>

          {/* Footer CTA */}
          <View style={styles.footer}>
            <Pressable
              onPress={onBack}
              hitSlop={HIT}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>{isFirstStep ? "Back" : "Back"}</Text>
            </Pressable>

            <View style={{ width: 12 }} />

            <Pressable
              onPress={onNext}
              disabled={q.required && !isValid}
              hitSlop={HIT}
              style={({ pressed }) => [
                styles.primaryBtn,
                (q.required && !isValid) && styles.primaryBtnDisabled,
                pressed && !(q.required && !isValid) && styles.pressed,
              ]}
              accessibilityState={{ disabled: q.required && !isValid }}
            >
              <Text style={styles.primaryText}>{nextLabel}</Text>
            </Pressable>
          </View>

          {/* Progress hint */}
          <View style={styles.progressHint}>
            <Text style={styles.progressText}>
              {Math.min(step + 1, total)} / {total} • {Math.round(progress * 100)}%
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default OnboardingQuestionnaireScreen;

/* ---------------------------------- Styles --------------------------------- */

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BRAND.bg,
  },
  flex: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  cardWrap: {
    marginTop: 4,
  },

  footer: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  primaryBtnDisabled: {
    backgroundColor: "rgba(107, 78, 255, 0.45)",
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
  secondaryText: {
    color: BRAND.text,
    fontSize: 15,
    fontWeight: Platform.select({ ios: "600", android: "600", default: "600" }),
  },

  progressHint: {
    marginTop: 10,
    alignItems: "center",
  },
  progressText: {
    fontSize: 12,
    color: BRAND.subtext,
  },

  pressed: {
    opacity: 0.9,
  },
});
