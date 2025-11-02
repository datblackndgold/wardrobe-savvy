// src/hooks/useOnboardingStatus.ts
import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

/**
 * Policy:
 * - We ONLY gate on Firestore field: users/{uid}.hasSeenOnboardingV2
 * - New account (no user doc OR field missing/false) => needsOnboarding = true
 * - Existing users with hasSeenOnboardingV2 === true => skip onboarding
 */
export function useOnboardingStatus() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(auth.currentUser);
  const [loading, setLoading] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setFirebaseUser(u));
    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!firebaseUser) {
        // Not signed in; no onboarding decision yet
        setNeedsOnboarding(false);
        setLoading(false);
        return;
      }

      try {
        const ref = doc(db, "users", firebaseUser.uid);
        const snap = await getDoc(ref);

        if (!snap.exists()) {
          // No profile doc yet -> count as "new user" -> show onboarding
          if (!cancelled) {
            setNeedsOnboarding(true);
            setLoading(false);
          }
          return;
        }

        const data = snap.data() as Record<string, any>;
        const seen = !!data.hasSeenOnboardingV2;

        if (!cancelled) {
          setNeedsOnboarding(!seen);
          setLoading(false);
        }
      } catch {
        // Fail open: don't block app if Firestore read fails
        if (!cancelled) {
          setNeedsOnboarding(false);
          setLoading(false);
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  const api = useMemo(() => {
    return {
      /**
       * Mark onboarding as seen (idempotent).
       * Creates user doc if missing.
       */
      markOnboardingSeen: async () => {
        if (!firebaseUser) return;
        const ref = doc(db, "users", firebaseUser.uid);
        try {
          await setDoc(
            ref,
            {
              hasSeenOnboardingV2: true,
              onboardingVersion: 2,
              onboardingSeenAt: serverTimestamp(),
            },
            { merge: true }
          );
          setNeedsOnboarding(false);
        } catch {
          // ignore; UI can retry
        }
      },

      /**
       * Reset flag so you can test onboarding again from Settings.
       */
      resetOnboardingFlag: async () => {
        if (!firebaseUser) return;
        const ref = doc(db, "users", firebaseUser.uid);
        // create/merge with false
        await setDoc(ref, { hasSeenOnboardingV2: false }, { merge: true });
        setNeedsOnboarding(true);
      },
    };
  }, [firebaseUser]);

  return { user: firebaseUser, loading, needsOnboarding, ...api };
}
