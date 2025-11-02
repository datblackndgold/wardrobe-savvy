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
    } catch {}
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
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />

      <Image source={require("../assets/logo.png")} style={styles.logo} />

      <Text style={styles.title}>👋 Welcome to Wardrobe Savvy</Text>
      <Text style={styles.subtitle}>Let’s personalize your experience.</Text>

      {/* Progress */}
      <View style={styles.progressWrap}>
        <View style={[styles.progressBar, { width: `${progress}%` }]} />
      </View>
      <Text style={styles.progressText}>
        {stepIndex + 1} / {STEPS.length}
      </Text>

      <View style={styles.card}>
        <Text style={styles.question}>{step.question}</Text>

        {/* SINGLE-SELECT */}
        {step.kind === "single" && (
          <View style={styles.optionsWrap}>
            {step.options!.map((opt) => {
              const selected = answers[step.key] === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  style={[styles.option, selected && styles.optionSelected]}
                  onPress={() => onSelectOption(opt)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{opt}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* NUMBER INPUT (e.g., hours) */}
        {step.kind === "number" && (
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              keyboardType={Platform.OS === "android" ? "number-pad" : "numeric"}
              value={numberDisplay(step.key)}
              onChangeText={onChangeNumber}
              placeholder={step.placeholder ?? "Enter a number"}
              maxLength={5}
            />
            <Text style={styles.inputSuffix}>hrs</Text>
          </View>
        )}

        {/* CURRENCY INPUT (digits only; show $ prefix, store raw digits) */}
        {step.kind === "currency" && (
          <View style={styles.inputRow}>
            <Text style={styles.currencyPrefix}>$</Text>
            <TextInput
              style={[styles.input, { paddingLeft: 6 }]}
              keyboardType={Platform.OS === "android" ? "number-pad" : "numeric"}
              value={currencyDisplay(step.key)}
              onChangeText={onChangeCurrency}
              placeholder={step.placeholder ?? "Enter amount"}
              maxLength={6}
            />
            <Text style={styles.inputSuffix}>/mo</Text>
          </View>
        )}
      </View>

      {/* Nav controls: no auto-advance; user taps Next */}
      <View style={styles.navRow}>
        <TouchableOpacity
          onPress={onBack}
          disabled={stepIndex === 0}
          style={[styles.navBtn, stepIndex === 0 && styles.navBtnDisabled]}
        >
          <Text style={[styles.navText, stepIndex === 0 && styles.navTextDisabled]}>Back</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onNext}
          disabled={!canProceed()}
          style={[styles.cta, !canProceed() && styles.ctaDisabled]}
        >
          <Text style={styles.ctaText}>{stepIndex === STEPS.length - 1 ? "Finish" : "Next"}</Text>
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
      >
        <Text style={styles.skipText}>Skip for now</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff", padding: 24, paddingTop: 32, alignItems: "center" },
  logo: { width: 100, height: 100, resizeMode: "contain", marginBottom: 10 },
  title: { fontSize: 22, fontWeight: "700", color: "#222", textAlign: "center" },
  subtitle: { fontSize: 14, color: "#666", marginTop: 4, marginBottom: 16, textAlign: "center" },

  progressWrap: {
    width: "100%",
    height: 8,
    backgroundColor: "#EEE",
    borderRadius: 6,
    overflow: "hidden",
    marginTop: 6,
  },
  progressBar: { height: "100%", backgroundColor: "#3887fd" },
  progressText: { marginTop: 6, color: "#666", fontSize: 12 },

  card: {
    width: "100%",
    backgroundColor: "#f9f9fc",
    borderRadius: 16,
    padding: 16,
    marginTop: 12,
  },
  question: { fontSize: 18, fontWeight: "700", color: "#111", marginBottom: 12 },

  optionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  option: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: "#ffffff",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#dcdce5",
  },
  optionSelected: { backgroundColor: "#e7efff", borderColor: "#3887fd" },
  optionText: { color: "#333", fontWeight: "600" },
  optionTextSelected: { color: "#1456d9" },

  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#dcdce5",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  input: { flex: 1, fontSize: 18, color: "#111", paddingVertical: 8 },
  inputSuffix: { marginLeft: 8, color: "#666", fontSize: 16 },
  currencyPrefix: { marginRight: 6, color: "#111", fontSize: 18, fontWeight: "700" },

  navRow: { flexDirection: "row", width: "100%", gap: 12, marginTop: 16 },
  navBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#dcdce5",
    alignItems: "center",
    backgroundColor: "#fff",
  },
  navBtnDisabled: { opacity: 0.5 },
  navText: { fontWeight: "700", color: "#333" },
  navTextDisabled: { color: "#999" },

  cta: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: "#3887fd", alignItems: "center" },
  ctaDisabled: { backgroundColor: "#aac8ff" },
  ctaText: { color: "#fff", fontWeight: "800", fontSize: 16 },

  skip: { marginTop: 14 },
  skipText: { color: "#666", textDecorationLine: "underline" },
});
