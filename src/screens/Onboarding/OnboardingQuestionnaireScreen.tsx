// src/screens/Onboarding/OnboardingQuestionnaireScreen.tsx
/**
 * Wardrobe Savvy — OnboardingQuestionnaireScreen
 * ----------------------------------------------
 * - Renders the 23-question invested onboarding flow
 * - Persists answers + step with usePersistedAnswers()
 * - Auto-advances on single/chips answers (configurable)
 * - Validates per-question; disables Next until valid when required
 * - On last step, navigates to OnboardingResults (do NOT set completed here)
 *
 * navigation.replace('OnboardingResults', { answers })
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import ProgressHeader from "../../components/onboarding/ProgressHeader.tsx";
import QuestionCard from "../../components/onboarding/QuestionCard.tsx";
import questions, {
  ONBOARDING_TOTAL_QUESTIONS,
} from "../../utils/onboardingQuestions.ts";
import usePersistedAnswers from "../../hooks/usePersistedAnswers.ts";
import type { Question } from "../../types/onboarding.ts";

// ✅ numeric override (text box + steppers)
import NumberField from "./components/NumberField.tsx";

/* --------------------------------- Analytics -------------------------------- */
let analytics: any = {};
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  analytics = require("../../utils/analytics.ts");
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

/* ------------------------------- Helpers ----------------------------------- */

/**
 * Heuristics to render a numeric text input instead of a slider.
 * We force a NumberField for:
 *  - known IDs (hours per week / monthly spend),
 *  - step indices (Step 3 & Step 19 in your 23-step flow),
 *  - or if a question declares type: 'number'.
 *
 * NOTE: `(q as any).type` is used so we can support a custom "number" type
 * even if your QuestionType union doesn't include it yet.
 */
const FORCE_NUMBER_IDS = new Set<string>([
  "hours_per_week_outfit_time",
  "time_cost_hours_per_week",
  "hoursPerWeek",
  "q_hours_per_week",
  "monthly_clothing_spend",
  "monthly_spend",
  "monthlyClothingSpend",
  "q_monthly_spend",
]);

function shouldUseNumberField(q: Question, stepIndex: number) {
  const qType = (q as any)?.type as string | undefined;
  if (qType === "number") return true;
  if (FORCE_NUMBER_IDS.has(String((q as any).id))) return true;
  // Fallback to step positions from your screenshots (0-based: 2 and 18)
  if (stepIndex === 2 || stepIndex === 18) return true;
  return false;
}

function extractMinMaxStep(q: any) {
  const min = (q?.min ?? q?.range?.min ?? 0) as number;
  const max = (q?.max ?? q?.range?.max ?? 100) as number;
  const step = (q?.step ?? q?.range?.step ?? 1) as number;
  return { min, max, step };
}

function inferAffixesFromTitle(title: string) {
  const t = (title || "").toLowerCase();
  const prefix = t.includes("spend") || t.includes("$") || t.includes("budget") ? "$" : undefined;
  const suffix =
    t.includes("hour") ? "hrs" : t.includes("minute") ? "min" : undefined;
  return { prefix, suffix };
}

/* ------------------------------- Screen Component --------------------------- */

const OnboardingQuestionnaireScreen = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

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
    // Default: non-required considered valid until QuestionCard or NumberField reports validity
    setIsValid(!q.required);
  }, [q]);

  // Handle answer change from QuestionCard/NumberField
  const handleChange = useCallback(
    (val: any) => {
      if (!q) return;
      updateAnswer(q.id, val);

      const qType = ((q as any)?.type as string) || "";
      analytics.onboarding_step_answer?.({
        id: q.id,
        type: qType,
        value_kind:
          qType === "shortText"
            ? "text"
            : qType === "slider" || qType === "number"
            ? "number"
            : Array.isArray(val)
            ? "multi"
            : "single",
      });

      // Auto-advance on single & chips only
      const shouldAuto =
        (qType === "single" && !!val) ||
        (qType === "chips" && Array.isArray(val) && val.length > 0);

      if (shouldAuto && !isLastStep && !advanceLockRef.current) {
        advanceLockRef.current = true;
        setTimeout(() => {
          next();
          advanceLockRef.current = false;
        }, 160);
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
      // Finalize & go to results (do NOT mark onboarding complete here)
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

  // Optional Skip (keeps user in happy path—straight to results)
  const onSkip = useCallback(() => {
    navigation.replace("OnboardingResults", { answers });
  }, [navigation, answers]);

  if (!q) {
    // Safety guard (shouldn’t happen)
    return (
      <SafeAreaView
        style={[styles.safe, { justifyContent: "center", alignItems: "center" }]}
      >
        <Text style={{ color: BRAND.text }}>Loading…</Text>
      </SafeAreaView>
    );
  }

  // --- NumberField override wiring ---
  const useNumberField = shouldUseNumberField(q, step);
  const currentValue = (answers as any)[q.id];

  // Keep validity in sync for NumberField (required + within range)
  useEffect(() => {
    if (!useNumberField) return;
    const { min, max } = extractMinMaxStep(q as any);
    const n = typeof currentValue === "number" ? currentValue : Number(currentValue);
    const ok =
      !q.required ||
      (Number.isFinite(n) && n >= (min ?? -Infinity) && n <= (max ?? Infinity));
    setIsValid(ok);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNumberField, currentValue, q?.required]);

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
          contentInsetAdjustmentBehavior="always"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: 20 + insets.bottom },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.cardWrap}>
            {useNumberField ? (
              <>
                {/* Render title and helper via NumberField label */}
                <NumberField
                  label={String((q as any).title ?? (q as any).prompt ?? "")}
                  value={
                    typeof currentValue === "number"
                      ? currentValue
                      : currentValue === undefined || currentValue === null || currentValue === ""
                      ? 0
                      : Number(currentValue)
                  }
                  onChange={(n) => {
                    handleChange(n);
                    if (!q.required) setIsValid(true);
                  }}
                  {...extractMinMaxStep(q as any)}
                  {...inferAffixesFromTitle(
                    String((q as any).title ?? (q as any).prompt ?? "")
                  )}
                  placeholder="0"
                />
                {(q as any).subtitle ? (
                  <Text style={{ marginTop: 8, color: BRAND.subtext }}>
                    {(q as any).subtitle}
                  </Text>
                ) : null}
              </>
            ) : (
              <QuestionCard
                question={q}
                value={(answers as any)[q.id]}
                onChange={handleChange}
                onValidityChange={handleValidity}
                autofocus={(q as any).type === "shortText"}
              />
            )}
          </View>

          {/* Footer CTA */}
          <View style={styles.footer}>
            <Pressable
              onPress={onBack}
              hitSlop={HIT}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Text style={styles.secondaryText}>Back</Text>
            </Pressable>

            <View style={{ width: 12 }} />

            <Pressable
              onPress={onNext}
              disabled={q.required && !isValid}
              hitSlop={HIT}
              style={({ pressed }) => [
                styles.primaryBtn,
                q.required && !isValid && styles.primaryBtnDisabled,
                pressed && !(q.required && !isValid) && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={nextLabel}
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
    shadowOpacity: Platform.select({ ios: 0.12, android: 0.2, default: 0.12 }) as number,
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
