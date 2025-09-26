// src/auth/useGoogleAuth.ts
import * as React from "react";
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import { makeRedirectUri } from "expo-auth-session";
import Constants from "expo-constants";
import type { AuthRequest } from "expo-auth-session";
import { onAuthStateChanged, signOut as fbSignOut, type User } from "firebase/auth";

import {
  auth,
  signInWithGoogleTokens, // direct sign-in
  linkWithGoogle,          // link current (anonymous) user to Google
} from "../firebase.ts";

// Required on iOS to complete the OAuth flow
WebBrowser.maybeCompleteAuthSession();

type Mode = "auto" | "link" | "signIn";

type HookReturn = {
  user: User | null;
  busy: boolean;
  error: string | null;
  request: AuthRequest | null;
  redirectUri?: string | null; // handy for debugging/safelisting
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

/**
 * Helper: pick the right Google clientId for the current runtime.
 * Env var names come from app.config extra → EXPO_PUBLIC_*.
 */
function resolveGoogleClientId(): { clientId: string | undefined; label: string } {
  const expo = Constants.expoConfig?.extra?.GOOGLE_EXPO_CLIENT_ID as string | undefined;
  const android = Constants.expoConfig?.extra?.GOOGLE_ANDROID_CLIENT_ID as string | undefined;
  const ios = Constants.expoConfig?.extra?.GOOGLE_IOS_CLIENT_ID as string | undefined;
  const web = Constants.expoConfig?.extra?.GOOGLE_WEB_CLIENT_ID as string | undefined;

  const isExpoGo = Constants.appOwnership === "expo";

  if (isExpoGo) return { clientId: expo, label: "expo" };
  if (Platform.OS === "android") return { clientId: android, label: "android" };
  if (Platform.OS === "ios") return { clientId: ios, label: "ios" };
  if (Platform.OS === "web") return { clientId: web, label: "web" };
  return { clientId: undefined, label: "unknown" };
}

/**
 * useGoogleAuth
 * - mode = "auto": if current user is anonymous, LINK to Google; otherwise SIGN IN.
 * - mode = "link": always link the current user (expects a logged-in anonymous user).
 * - mode = "signIn": always sign in (used for fresh sessions).
 */
export function useGoogleAuth(options?: { mode?: Mode }): HookReturn {
  const mode: Mode = options?.mode ?? "auto";

  const [user, setUser] = React.useState<User | null>(auth.currentUser ?? null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [redirectUri, setRedirectUri] = React.useState<string | null>(null);

  // Keep local user in sync with Firebase
  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, setUser);
    return () => unsub();
  }, []);

  const { clientId, label: clientLabel } = resolveGoogleClientId();

  // Create the Google auth request (older API typing → single clientId)
  // Do NOT pass redirectUri or useProxy; let the provider compute it.
  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId,
    scopes: ["profile", "email"],
  });

  // Expose/log the redirect actually used (useful for safelisting in GCP)
  React.useEffect(() => {
    if (request?.redirectUri) {
      setRedirectUri(request.redirectUri);
      console.log("[Google] client:", clientLabel, "redirectUri:", request.redirectUri);
    } else {
      // Fallback: compute a best-effort URI just for logging (not passed to the request)
      const guess = makeRedirectUri(); // types-compatible in your SDK
      setRedirectUri(guess);
      console.log("[Google] client:", clientLabel, "redirectUri (guessed):", guess);
    }
  }, [request, clientLabel]);

  // Finish sign-in/link when Google returns
  React.useEffect(() => {
    (async () => {
      if (!response || response.type !== "success") return;
      try {
        setBusy(true);
        setError(null);
        const { idToken, accessToken } = response.authentication ?? {};

        if (!idToken && !accessToken) {
          throw new Error("Google did not return tokens.");
        }

        const shouldLink =
          mode === "link" || (mode === "auto" && auth.currentUser?.isAnonymous);

        if (shouldLink) {
          if (!auth.currentUser) throw new Error("No current user to link.");
          await linkWithGoogle(idToken ?? "", accessToken ?? undefined);
        } else {
          await signInWithGoogleTokens(idToken ?? null, accessToken ?? null);
        }
      } catch (e: any) {
        setError(e?.message ?? String(e));
      } finally {
        setBusy(false);
      }
    })();
  }, [response, mode]);

  // Launch Google
  const signIn = async () => {
    if (!clientId) {
      setError(
        Constants.appOwnership === "expo"
          ? "Missing EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID"
          : Platform.OS === "web"
          ? "Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID"
          : Platform.OS === "ios"
          ? "Missing EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID"
          : "Missing EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID"
      );
      return;
    }
    setError(null);
    setBusy(true);
    try {
      // No options — some SDKs don’t type `useProxy` or custom prompt options.
      await promptAsync();
    } finally {
      setBusy(false);
    }
  };

  // Firebase sign-out
  const signOut = async () => {
    setBusy(true);
    setError(null);
    try {
      await fbSignOut(auth);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return { user, busy, error, request, redirectUri, signIn, signOut };
}

export default useGoogleAuth;
