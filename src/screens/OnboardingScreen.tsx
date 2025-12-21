// src/screens/OnboardingScreen.tsx
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  StatusBar,
  TextInput,
  Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation } from "@react-navigation/native";
import { auth, db } from "../firebase";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { useTheme } from "../context/ThemeContext.tsx";
import { SafeAreaView } from "react-native-safe-area-context";

// Helper for alpha if needed, or stick to theme tokens
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

type StepKind = "single" | "number" | "currency";

type Step = {
  key: string;
  kind: StepKind;
  question: string;
  options?: string[]; // for "single"
  placeholder?: string; // for inputs
  min?: number;
  max?: number;
};

const STEPS: Step[] = [
  {
    key: "goal",
    kind: "single",
    question: "What's your main style goal?",
    options: ["Look sharper daily", "Declutter closet", "Plan weekly outfits", "Save time each morning"],
  },
  {
    key: "hoursPerWeek",
    kind: "number",
    question: "How many hours do you typically work per week?",
    placeholder: "e.g., 40",
    min: 0,
    max: 120,
  },
  {
    key: "budgetPerMonth",
    kind: "currency",
    question: "What’s your clothing budget per month?",
    placeholder: "e.g., 150",
    min: 0,
    max: 100000,
  },
  {
    key: "styleVibe",
    kind: "single",
    question: "Pick a style vibe to start with",
    options: ["Casual", "Sporty", "Minimal", "Trendy", "Business"],
  },
];

function sanitizeDigits(v: string) {
  return v.replace(/[^\d]/g, "");
}

export default function OnboardingScreen() {
  const t = useTheme();
  const navigation = useNavigation<any>();

  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const step = useMemo(() => STEPS[stepIndex], [stepIndex]);

  // If user somehow lands here after completing, bounce to Home
  useEffect(() => {
    (async () => {
      const done = await AsyncStorage.getItem("onboardingDone");
      if (done === "true") goHome();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goHome = () => {
    try {
      navigation.reset({ index: 0, routes: [{ name: "Home" }] });
    } catch {
      navigation.replace?.("Home");
    }
  };

  const onSelectOption = (value: string) => {
    // Only select; DO NOT auto-advance
    setAnswers((prev) => ({ ...prev, [step.key]: value }));
  };

  const onChangeNumber = (text: string) => {
    const digits = sanitizeDigits(text);
    setAnswers((prev) => ({ ...prev, [step.key]: digits }));
  };

  const onChangeCurrency = (text: string) => {
    const digits = sanitizeDigits(text);
    setAnswers((prev) => ({ ...prev, [step.key]: digits }));
  };

  const canProceed = () => {
    const val = answers[step.key];
    if (step.kind === "single") return !!val;
    if (step.kind === "number" || step.kind === "currency") {
      if (val === undefined || val === null || val === "") return false;
      const n = Number(val);
      if (Number.isNaN(n)) return false;
      if (step.min !== undefined && n < step.min) return false;
      if (step.max !== undefined && n > step.max) return false;
      return true;
    }
    return false;
  };

  const onNext = async () => {
    if (stepIndex < STEPS.length - 1) {
      setStepIndex((i) => i + 1);
      return;
    }
    // Finished: persist and exit
    try {
      await AsyncStorage.setItem("onboardingDone", "true");
      const uid = auth.currentUser?.uid;
      if (uid) {
        await setDoc(
          doc(db, "users", uid),
          {
            hasSeenOnboardingV2: true,
            onboardingVersion: 2,
            onboardingSeenAt: serverTimestamp(),
            onboardingAnswers: answers,
          },
          { merge: true }
        );
      }
    } catch { }
    goHome();
  };

  const onBack = () => {
    if (stepIndex > 0) setStepIndex((i) => i - 1);
  };

  // Helpers for displaying typed values
  const numberDisplay = (key: string) => String(answers[key] ?? "");
  const currencyDisplay = (key: string) => {
    const raw = String(answers[key] ?? "");
    return raw; // keep it simple: plain digits typed by user (we show $ prefix in UI)
  };

  const progress = Math.round(((stepIndex + 1) / STEPS.length) * 100);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.colors.background }]} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={t.colors.background} />

      <Image source={require("../assets/logo.png")} style={styles.logo} />

      <Text style={[t.textStyles.h2, { color: t.colors.textPrimary, textAlign: "center", fontWeight: "700" }]}>👋 Welcome to Wardrobe Savvy</Text>
      <Text style={[t.textStyles.body, { color: t.colors.textSecondary, marginTop: 4, marginBottom: 16, textAlign: "center" }]}>Let’s personalize your experience.</Text>

      {/* Progress */}
      <View style={[styles.progressWrap, { backgroundColor: withAlpha(t.colors.muted, 0.2) }]}>
        <View style={[styles.progressBar, { width: `${progress}%`, backgroundColor: t.colors.primary }]} />
      </View>
      <Text style={[styles.progressText, { color: t.colors.textSecondary }]}>
        {stepIndex + 1} / {STEPS.length}
      </Text>

      <View style={[styles.card, { backgroundColor: t.colors.cardBackground }]}>
        <Text style={[styles.question, t.textStyles.h3, { color: t.colors.textPrimary }]}>{step.question}</Text>

        {/* SINGLE-SELECT */}
        {step.kind === "single" && (
          <View style={styles.optionsWrap}>
            {step.options!.map((opt) => {
              const selected = answers[step.key] === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  style={[
                    styles.option,
                    { backgroundColor: t.colors.white, borderColor: t.colors.border },
                    selected && { backgroundColor: withAlpha(t.colors.primary, 0.1), borderColor: t.colors.primary }
                  ]}
                  onPress={() => onSelectOption(opt)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.optionText, { color: t.colors.textPrimary }, selected && { color: t.colors.primary }]}>{opt}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* NUMBER INPUT (e.g., hours) */}
        {step.kind === "number" && (
          <View style={[styles.inputRow, { backgroundColor: t.colors.white, borderColor: t.colors.border }]}>
            <TextInput
              style={[styles.input, { color: t.colors.textPrimary }]}
              keyboardType={Platform.OS === "android" ? "number-pad" : "numeric"}
              value={numberDisplay(step.key)}
              onChangeText={onChangeNumber}
              placeholder={step.placeholder ?? "Enter a number"}
              placeholderTextColor={t.colors.placeholder}
              maxLength={5}
            />
            <Text style={[styles.inputSuffix, { color: t.colors.textSecondary }]}>hrs</Text>
          </View>
        )}

        {/* CURRENCY INPUT (digits only; show $ prefix, store raw digits) */}
        {step.kind === "currency" && (
          <View style={[styles.inputRow, { backgroundColor: t.colors.white, borderColor: t.colors.border }]}>
            <Text style={[styles.currencyPrefix, { color: t.colors.textPrimary }]}>$</Text>
            <TextInput
              style={[styles.input, { paddingLeft: 6, color: t.colors.textPrimary }]}
              keyboardType={Platform.OS === "android" ? "number-pad" : "numeric"}
              value={currencyDisplay(step.key)}
              onChangeText={onChangeCurrency}
              placeholder={step.placeholder ?? "Enter amount"}
              placeholderTextColor={t.colors.placeholder}
              maxLength={6}
            />
            <Text style={[styles.inputSuffix, { color: t.colors.textSecondary }]}>/mo</Text>
          </View>
        )}
      </View>

      {/* Nav controls: no auto-advance; user taps Next */}
      <View style={styles.navRow}>
        <TouchableOpacity
          onPress={onBack}
          disabled={stepIndex === 0}
          style={[
            styles.navBtn,
            { backgroundColor: t.colors.white, borderColor: t.colors.border },
            stepIndex === 0 && styles.navBtnDisabled
          ]}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={[styles.navText, { color: t.colors.textPrimary }, stepIndex === 0 && { color: t.colors.textSecondary }]}>Back</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onNext}
          disabled={!canProceed()}
          style={[
            styles.cta,
            { backgroundColor: t.colors.primary },
            !canProceed() && { opacity: 0.5 }
          ]}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={[styles.ctaText, { color: t.colors.white }]}>{stepIndex === STEPS.length - 1 ? "Finish" : "Next"}</Text>
        </TouchableOpacity>
      </View>

      {/* Skip (optional) */}
      <TouchableOpacity
        onPress={async () => {
          await AsyncStorage.setItem("onboardingDone", "true");
          const uid = auth.currentUser?.uid;
          if (uid) {
            await setDoc(
              doc(db, "users", uid),
              { hasSeenOnboardingV2: true, onboardingVersion: 2, onboardingSeenAt: serverTimestamp() },
              { merge: true }
            );
          }
          goHome();
        }}
        style={styles.skip}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <Text style={[styles.skipText, { color: t.colors.textSecondary }]}>Skip for now</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, alignItems: "center" },
  logo: { width: 100, height: 100, resizeMode: "contain", marginBottom: 10 },
  // title: replaced by t.textStyles.h1
  // subtitle: replaced by t.textStyles.body

  progressWrap: {
    width: "100%",
    height: 8,
    borderRadius: 6,
    overflow: "hidden",
    marginTop: 6,
  },
  progressBar: { height: "100%" },
  progressText: { marginTop: 6, fontSize: 12 },

  card: {
    width: "100%",
    borderRadius: 16,
    padding: 16,
    marginTop: 12,
  },
  question: { fontWeight: "700", marginBottom: 12 },

  optionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  option: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  // optionSelected handled inline
  optionText: { fontWeight: "600" },
  // optionTextSelected handled inline

  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  input: { flex: 1, fontSize: 18, paddingVertical: 8 },
  inputSuffix: { marginLeft: 8, fontSize: 16 },
  currencyPrefix: { marginRight: 6, fontSize: 18, fontWeight: "700" },

  navRow: { flexDirection: "row", width: "100%", gap: 12, marginTop: 16 },
  navBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  navBtnDisabled: { opacity: 0.5 },
  navText: { fontWeight: "700" },
  navTextDisabled: {}, // handled inline

  cta: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: "center" },
  ctaDisabled: {}, // handled inline or by opacity
  ctaText: { fontWeight: "800", fontSize: 16 },

  skip: { marginTop: 14 },
  skipText: { textDecorationLine: "underline" },
});
