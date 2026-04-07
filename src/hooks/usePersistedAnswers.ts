// src/hooks/usePersistedAnswers.ts
/**
 * Wardrobe Savvy — usePersistedAnswers
 * ------------------------------------
 * A resilient React hook that:
 *  - Hydrates onboarding answers + step from AsyncStorage
 *  - Debounces writes to avoid jank
 *  - Safely parses JSON with versioning room
 *  - Exposes helpers for next/back/reset/complete
 *
 * Works with:
 *  - src/utils/onboardingStorageKeys.ts
 *  - src/types/onboarding.ts
 *  - src/utils/onboardingQuestions.ts (for total count, optional)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  ONBOARDING_ANSWERS_KEY,
  ONBOARDING_STEP_KEY,
  ONBOARDING_COMPLETED_KEY,
} from "../utils/onboardingStorageKeys";

import type {
  OnboardingAnswers,
  AnswerKey,
} from "../types/onboarding";

import questions, {
  ONBOARDING_TOTAL_QUESTIONS,
  getQuestionIndexById,
} from "../utils/onboardingQuestions";

/* -------------------------------------------------------------------------- */
/* Types & defaults                                                           */
/* -------------------------------------------------------------------------- */

type DebounceHandle = ReturnType<typeof setTimeout>;

export interface UsePersistedAnswersOptions {
  /** Total number of questions; defaults to the exported constant (23). */
  totalQuestions?: number;
  /** If true (default), set startedAt the first time the hook hydrates. */
  autoStartTimestamp?: boolean;
  /** Debounce duration in ms; default 300. */
  debounceMs?: number;
}

export interface UsePersistedAnswers {
  answers: OnboardingAnswers;
  step: number;

  /** 0..1 (e.g., 0.35 for 35% done) */
  progress: number;

  /** Convenience: `step === 0` */
  isFirstStep: boolean;
  /** Convenience: `step === totalQuestions - 1` */
  isLastStep: boolean;

  /** Update a single answer key with value (merges). Persists (debounced). */
  updateAnswer: (id: AnswerKey, value: any) => void;

  /** Jump to an absolute step index (bounds clamped). Persists (debounced). */
  goToStep: (next: number) => void;

  /** Convenience step helpers (persisted). */
  next: () => void;
  back: () => void;

  /** Set startedAt if missing; set completedAt now and mark local completed flag. */
  markStartedIfNeeded: () => Promise<void>;
  markCompleted: () => Promise<void>;

  /** Reset flow in-memory and on-disk but keep startedAt; use clearAllLocal to nuke everything. */
  reset: () => Promise<void>;

  /** Remove all local keys for a fresh start (answers, step, completed). */
  clearAllLocal: () => Promise<void>;

  /** Timestamps (ms) mirrored in local answers metadata for convenience. */
  startedAt?: number;
  completedAt?: number;

  /** Total questions used by this hook instance. */
  total: number;

  /** Manually set multiple answers at once (merge + persist debounced). */
  setAnswers: (partial: Partial<OnboardingAnswers>) => void;
}

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

function safeParse<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

/* -------------------------------------------------------------------------- */
/* Hook                                                                        */
/* -------------------------------------------------------------------------- */

export function usePersistedAnswers(
  opts: UsePersistedAnswersOptions = {}
): UsePersistedAnswers {
  const total = opts.totalQuestions ?? ONBOARDING_TOTAL_QUESTIONS;
  const debounceMs = opts.debounceMs ?? 300;
  const autoStartTimestamp = opts.autoStartTimestamp ?? true;

  const [answers, setAnswers] = useState<OnboardingAnswers>({});
  const [step, setStep] = useState<number>(0);

  const debounceRef = useRef<DebounceHandle | null>(null);
  const hydratedRef = useRef<boolean>(false);

  // Derived meta
  const startedAt = answers.startedAt;
  const completedAt = answers.completedAt;

  const progress = useMemo(
    () => (total > 0 ? (step + 1) / total : 0),
    [step, total]
  );

  const isFirstStep = step <= 0;
  const isLastStep = step >= total - 1;

  /* -------------------------------- Hydration ------------------------------- */

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [rawAnswers, rawStep] = await Promise.all([
          AsyncStorage.getItem(ONBOARDING_ANSWERS_KEY),
          AsyncStorage.getItem(ONBOARDING_STEP_KEY),
        ]);

        const parsed = safeParse<OnboardingAnswers>(rawAnswers) ?? {};
        const parsedStep = Number.isFinite(Number(rawStep))
          ? Number(rawStep)
          : 0;

        if (!mounted) return;

        setAnswers(parsed);
        setStep(clamp(parsedStep, 0, Math.max(0, total - 1)));

        // Auto-set startedAt (first hydrate) for analytics duration calc
        if (autoStartTimestamp && !parsed.startedAt) {
          const next = { ...parsed, startedAt: Date.now() };
          setAnswers(next);
          // persist asynchronously (debounced below)
          debouncedPersist(next, parsedStep);
        }
      } catch {
        // If anything goes wrong, start fresh (do not throw in UI)
        setAnswers({});
        setStep(0);
      } finally {
        hydratedRef.current = true;
      }
    })();

    return () => {
      mounted = false;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]); // re-hydrate if total changes (rare)

  /* ----------------------------- Debounced Persist ---------------------------- */

  const debouncedPersist = useCallback(
    (nextAnswers: OnboardingAnswers, nextStep?: number) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(async () => {
        try {
          await AsyncStorage.setItem(
            ONBOARDING_ANSWERS_KEY,
            JSON.stringify(nextAnswers)
          );
          if (typeof nextStep === "number") {
            await AsyncStorage.setItem(ONBOARDING_STEP_KEY, String(nextStep));
          }
        } catch {
          // Swallow write errors; user can still proceed (best-effort cache)
        }
      }, debounceMs);
    },
    [debounceMs]
  );

  /* ------------------------------- API methods ------------------------------- */

  const updateAnswer = useCallback(
    (id: AnswerKey, value: any) => {
      setAnswers((prev) => {
        const next: OnboardingAnswers = { ...prev, [id]: value };
        debouncedPersist(next);
        return next;
      });
    },
    [debouncedPersist]
  );

  const setAnswersBatch = useCallback(
    (partial: Partial<OnboardingAnswers>) => {
      setAnswers((prev) => {
        const next = { ...prev, ...partial };
        debouncedPersist(next);
        return next;
      });
    },
    [debouncedPersist]
  );

  const goToStep = useCallback(
    (next: number) => {
      const bounded = clamp(next, 0, Math.max(0, total - 1));
      setStep(bounded);
      // persist step along with current answers snapshot
      debouncedPersist(answers, bounded);
    },
    [answers, total, debouncedPersist]
  );

  const next = useCallback(() => {
    goToStep(step + 1);
  }, [step, goToStep]);

  const back = useCallback(() => {
    goToStep(step - 1);
  }, [step, goToStep]);

  const markStartedIfNeeded = useCallback(async () => {
    if (answers.startedAt) return;
    const next = { ...answers, startedAt: Date.now() };
    setAnswers(next);
    // Persist immediately (not debounced) for reliability
    try {
      await AsyncStorage.setItem(ONBOARDING_ANSWERS_KEY, JSON.stringify(next));
    } catch {}
  }, [answers]);

  const markCompleted = useCallback(async () => {
    const now = Date.now();
    const next = { ...answers, completedAt: now };
    setAnswers(next);
    try {
      await AsyncStorage.setItem(ONBOARDING_ANSWERS_KEY, JSON.stringify(next));
      await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, "true");
    } catch {}
  }, [answers]);

  const reset = useCallback(async () => {
    // Keep startedAt if present; reset step and answers (except startedAt)
    const keptStartedAt = answers.startedAt;
    const base: OnboardingAnswers = keptStartedAt
      ? { startedAt: keptStartedAt, version: answers.version }
      : {};
    setAnswers(base);
    setStep(0);
    try {
      await AsyncStorage.setItem(ONBOARDING_ANSWERS_KEY, JSON.stringify(base));
      await AsyncStorage.setItem(ONBOARDING_STEP_KEY, "0");
      // Do not clear ONBOARDING_COMPLETED_KEY here; Reset is for redoing Q&A
    } catch {}
  }, [answers.startedAt, answers.version]);

  const clearAllLocal = useCallback(async () => {
    setAnswers({});
    setStep(0);
    try {
      await AsyncStorage.multiRemove([
        ONBOARDING_ANSWERS_KEY,
        ONBOARDING_STEP_KEY,
        ONBOARDING_COMPLETED_KEY,
      ]);
    } catch {}
  }, []);

  /* ------------------------------ Invariants/UX ------------------------------ */

  // Ensure we never point to an invalid id if someone navigates by id externally
  // (Utility showcase; currently unused but handy)
  const goToQuestionId = useCallback(
    (id: AnswerKey) => {
      const idx = getQuestionIndexById(id);
      goToStep(idx >= 0 ? idx : 0);
    },
    [goToStep]
  );
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _ = goToQuestionId; // avoid unused warning if not used elsewhere

  /* --------------------------------- Return --------------------------------- */

  return {
    answers,
    step,
    progress,
    isFirstStep,
    isLastStep,
    updateAnswer,
    goToStep,
    next,
    back,
    markStartedIfNeeded,
    markCompleted,
    reset,
    clearAllLocal,
    startedAt,
    completedAt,
    total,
    setAnswers: setAnswersBatch,
  };
}

export default usePersistedAnswers;
