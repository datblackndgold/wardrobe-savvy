// src/components/OnboardingControls.tsx
import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from "react-native";
import { useOnboardingStatus } from "../hooks/useOnboarding";

export default function OnboardingControls() {
  const { user, resetOnboardingFlag, markOnboardingSeen } = useOnboardingStatus();
  const [busy, setBusy] = useState<"reset" | "seen" | null>(null);

  if (!user) return null; // hide when logged out

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Onboarding</Text>
      <Text style={styles.desc}>Control whether onboarding shows again on this account.</Text>

      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.btn, styles.primary]}
          disabled={busy !== null}
          onPress={async () => {
            try {
              setBusy("reset");
              await resetOnboardingFlag();
              Alert.alert("Onboarding reset", "Close the app and open it again to see onboarding.");
            } finally {
              setBusy(null);
            }
          }}
        >
          {busy === "reset" ? <ActivityIndicator /> : <Text style={styles.btnText}>Run onboarding again</Text>}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btn, styles.ghost]}
          disabled={busy !== null}
          onPress={async () => {
            try {
              setBusy("seen");
              await markOnboardingSeen();
              Alert.alert("Hidden", "Onboarding is marked complete for this account.");
            } finally {
              setBusy(null);
            }
          }}
        >
          {busy === "seen" ? <ActivityIndicator /> : <Text style={styles.btnGhostText}>Hide onboarding</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 16, backgroundColor: "#12131a", gap: 10, marginTop: 16 },
  title: { color: "white", fontWeight: "800", fontSize: 18 },
  desc: { color: "#9AA1AE" },
  row: { flexDirection: "row", gap: 12, marginTop: 8 },
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: "#7C5CFF" },
  ghost: { borderWidth: 1, borderColor: "#2B2F3A" },
  btnText: { color: "white", fontWeight: "700" },
  btnGhostText: { color: "#C9CEDA", fontWeight: "700" },
});
