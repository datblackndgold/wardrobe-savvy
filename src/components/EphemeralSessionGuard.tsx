// src/components/EphemeralSessionGuard.tsx
import React, { useEffect, useRef } from "react";
import { AppState, AppStateStatus } from "react-native";
import { auth } from "../firebase.ts";
import { getRememberMe } from "../utils/rememberMe.ts";

export default function EphemeralSessionGuard() {
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    let isMounted = true;

    // On cold start: if rememberMe is false and we have a user, sign them out immediately
    (async () => {
      const pref = await getRememberMe();
      if (!pref && auth.currentUser) {
        try { await auth.signOut(); } catch {}
      }
    })();

    const sub = AppState.addEventListener("change", async (nextState: AppStateStatus) => {
      // If user doesn’t want to be remembered, sign out as soon as we go background
      if (isMounted && appState.current.match(/active|foreground/) && nextState.match(/inactive|background/)) {
        const pref = await getRememberMe();
        if (!pref && auth.currentUser) {
          try { await auth.signOut(); } catch {}
        }
      }
      appState.current = nextState;
    });

    return () => {
      isMounted = false;
      sub.remove();
    };
  }, []);

  return null;
}
