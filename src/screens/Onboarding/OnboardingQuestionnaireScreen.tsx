// src/screens/Onboarding/OnboardingQuestionnaireScreen.tsx
/**
 * Wardrobe Savvy — OnboardingQuestionnaireScreen
 * ------------------------------------------------
 * - NO auto-advance: user must tap Next to continue.
 * - Persists answers + step with usePersistedAnswers()
 * - Validates per-question; disables Next until valid when required
 * - On last step, navigates to OnboardingResults (do NOT mark completed here)
 *
 * navigation.replace('OnboardingResults', { answers })
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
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

// Numeric override (textbox + steppers)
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
 * Prefer schema-driven flags, but keep ID + step fallbacks.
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
  const wantsNumber =
    (q as any)?.input === "number" || (q as any)?.wantsNumberField === true;
  const qType = (q as any)?.type as string | undefined; // stringly-typed to avoid TS union issues
  const idMatch = FORCE_NUMBER_IDS.has(String((q as any).id));
  const stepFallback = stepIndex === 2 || stepIndex === 18; // 0-based fallback

  return Boolean(wantsNumber || qType === "number" || idMatch || stepFallback);
}

function extractMinMaxStep(q: any) {
  const min = (q?.min ?? q?.range?.min ?? 0) as number;
  const max = (q?.max ?? q?.range?.max ?? 100) as number;
  const step = (q?.step ?? q?.range?.step ?? 1) as number;
  return { min, max, step };
}

function inferAffixesFromTitle(title: string) {
  const t = (title || "").toLowerCase();
  const prefix =
    t.includes("spend") || t.includes("$") || t.includes("budget") ? "$" : undefined;
  const suffix = t.includes("hour")
    ? "hrs"
    : t.includes("minute")
    ? "min"
    : undefined;
  return { prefix, suffix };
}

/* ------------------------------- Screen ------------------------------------ */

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

  // Current question memo
  const q: Question | undefined = useMemo(() => questions[step], [step]);

  // Flag for "educational / info-only" step
  const isEducational: boolean = useMemo(
    () =>
      q
        ? (q as any).kind === "educational" ||
          (q as any).type === "info" ||
          (q as any).mode === "educational"
        : false,
    [q]
  );

  // On first mount, mark started (for timing analytics)
  useEffect(() => {
    markStartedIfNeeded();
    analytics.onboarding_start?.({ version: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fire "step_view" analytics when step changes
  useEffect(() => {
    if (q) {
      analytics.onboarding_step_view?.({
        step,
        id: (q as any).id,
        type: (q as any).type,
        kind: (q as any).kind,
      });
    }
  }, [step, q]);

  // When question changes, recompute default validity
  useEffect(() => {
    if (!q) return;
    // Educational steps are always "valid" (no input required)
    if (isEducational) {
      setIsValid(true);
    } else {
      // Default: non-required considered valid until child reports validity
      setIsValid(!(q as any).required);
    }
  }, [q, isEducational]);

  // Handle answer change from QuestionCard/NumberField — NO auto-advance
  const handleChange = useCallback(
    (val: any) => {
      if (!q || isEducational) return;

      updateAnswer((q as any).id, val);

      const qType = ((q as any)?.type as string) || "";
      const value_kind =
        typeof val === "number"
          ? "number"
          : Array.isArray(val)
          ? "multi"
          : qType === "shortText"
          ? "text"
          : "single";

      analytics.onboarding_step_answer?.({
        id: (q as any).id,
        type: qType,
        value_kind,
      });
    },
    [q, updateAnswer, isEducational]
  );

  // Handle validity changes from QuestionCard
  const handleValidity = useCallback(
    (ok: boolean) => {
      if (isEducational) {
        // ignore validity from children on educational screens
        setIsValid(true);
      } else {
        setIsValid(ok);
      }
    },
    [isEducational]
  );

  // Next button handler (manual only)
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

  // Optional Skip (straight to results)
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
  const useNumberField = !isEducational && shouldUseNumberField(q, step);
  const currentValue = (answers as any)[(q as any).id];

  // Keep validity in sync for NumberField (required + within range)
  useEffect(() => {
    if (!useNumberField || isEducational) return;
    const { min, max } = extractMinMaxStep(q as any);
    const n =
      typeof currentValue === "number"
        ? currentValue
        : currentValue === undefined ||
          currentValue === null ||
          currentValue === ""
        ? NaN
        : Number(currentValue);

    const ok =
      !(q as any).required ||
      (Number.isFinite(n) && n >= (min ?? -Infinity) && n <= (max ?? Infinity));

    setIsValid(ok);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNumberField, currentValue, (q as any)?.required, isEducational]);

  // Button label adapts on last step
  const nextLabel = isLastStep ? "See my style plan" : isEducational ? "Continue" : "Next";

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
            {isEducational ? (
              <>
                <Text style={styles.educationTitle}>
                  {String(
                    (q as any).title ??
                      (q as any).headline ??
                      (q as any).prompt ??
                      ""
                  )}
                </Text>
                {(q as any).body || (q as any).description ? (
                  <Text style={styles.educationBody}>
                    {String(
                      (q as any).body ??
                        (q as any).description ??
                        ""
                    )}
                  </Text>
                ) : null}
              </>
            ) : useNumberField ? (
              <>
                <NumberField
                  label={String(
                    (q as any).title ?? (q as any).prompt ?? ""
                  )}
                  value={
                    typeof currentValue === "number"
                      ? currentValue
                      : undefined
                  }
                  onChange={(n) => {
                    handleChange(n);
                    if (!(q as any).required) setIsValid(true);
                  }}
                  {...extractMinMaxStep(q as any)}
                  {...inferAffixesFromTitle(
                    String(
                      (q as any).title ?? (q as any).prompt ?? ""
                    )
                  )}
                  placeholder="0"
                />
                {(q as any).subtitle ? (
                  <Text style={styles.subtitleText}>
                    {(q as any).subtitle}
                  </Text>
                ) : null}
              </>
            ) : (
              <QuestionCard
                question={q}
                value={(answers as any)[(q as any).id]}
                onChange={handleChange}
                onValidityChange={handleValidity}
                autofocus={(q as any).type === "shortText"}
              />
            )}

            {/* Reason / "why we ask this" for normal questions */}
            {!isEducational && (q as any).reason ? (
              <Text style={styles.reasonText}>
                {(q as any).reason}
              </Text>
            ) : null}
          </View>

          {/* Footer CTA */}
          <View style={styles.footer}>
            <Pressable
              onPress={onBack}
              hitSlop={HIT}
              style={({ pressed }) => [
                styles.secondaryBtn,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Text style={styles.secondaryText}>Back</Text>
            </Pressable>

            <View style={{ width: 12 }} />

            <Pressable
              onPress={onNext}
              disabled={(q as any).required && !isValid}
              hitSlop={HIT}
              style={({ pressed }) => [
                styles.primaryBtn,
                (q as any).required && !isValid && styles.primaryBtnDisabled,
                pressed &&
                  !((q as any).required && !isValid) &&
                  styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={nextLabel}
              accessibilityState={{ disabled: (q as any).required && !isValid }}
            >
              <Text style={styles.primaryText}>{nextLabel}</Text>
            </Pressable>
          </View>

          {/* Progress hint */}
          <View style={styles.progressHint}>
            <Text style={styles.progressText}>
              {Math.min(step + 1, total)} / {total} •{" "}
              {Math.round(progress * 100)}%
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

  educationTitle: {
    fontSize: 20,
    fontWeight: Platform.select({ ios: "700", android: "700", default: "700" }),
    color: BRAND.text,
    marginBottom: 8,
  },
  educationBody: {
    fontSize: 14,
    lineHeight: 20,
    color: BRAND.subtext,
  },

  subtitleText: {
    marginTop: 8,
    color: BRAND.subtext,
    fontSize: 13,
  },

  reasonText: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 18,
    color: BRAND.subtext,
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
    shadowOpacity: Platform.select({
      ios: 0.12,
      android: 0.2,
      default: 0.12,
    }) as number,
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
    fontWeight: Platform.select({
      ios: "700",
      android: "700",
      default: "700",
    }),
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
    fontWeight: Platform.select({
      ios: "600",
      android: "600",
      default: "600",
    }),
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
