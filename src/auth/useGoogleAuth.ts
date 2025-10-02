// src/auth/useGoogleAuth.ts
import * as React from "react";
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import * as AuthSession from "expo-auth-session";
import Constants from "expo-constants";
import type { AuthRequest } from "expo-auth-session";
import { onAuthStateChanged, signOut as fbSignOut } from "firebase/auth";
import type { User } from "firebase/auth";

import {
  auth,
  signInWithGoogleTokens, // sign-in to Firebase using Google tokens
  linkWithGoogle,         // link current (anonymous) Firebase user to Google
} from "../firebase";

// Required on iOS to complete the OAuth flow
WebBrowser.maybeCompleteAuthSession();

type Mode = "auto" | "link" | "signIn";

type HookReturn = {
  user: User | null;
  busy: boolean;
  error: string | null;
  request: AuthRequest | null;
  redirectUri?: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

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

  const isExpoGo = Constants.appOwnership === "expo";

  // Read client IDs from app.config.js -> expo.extra (EXPO_PUBLIC_* envs)
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<
    string,
    string | undefined
  >;
  const androidClientId = extra.GOOGLE_ANDROID_CLIENT_ID;
  const iosClientId = extra.GOOGLE_IOS_CLIENT_ID;
  const webClientId = extra.GOOGLE_WEB_CLIENT_ID;
  const expoWebClientId = extra.GOOGLE_EXPO_CLIENT_ID; // Web client for Expo Go

  // Compute the correct redirect:
  // - Expo Go: proxy URL (https://auth.expo.io/@owner/slug)
  // - Native/dev client: custom scheme (wardrobesavvy://)
  const computedRedirect = React.useMemo(() => {
    if (isExpoGo) {
      return AuthSession.makeRedirectUri(); // proxy
    }
    return AuthSession.makeRedirectUri({ scheme: "wardrobesavvy" }); // native
  }, [isExpoGo]);

  React.useEffect(() => {
    setRedirectUri(computedRedirect);
  }, [computedRedirect]);

  // Request: use a single provider regardless of platform
  const [request, response, promptAsync] = Google.useAuthRequest({
    // Expo Go uses a Web client; native uses platform-specific client IDs
    clientId: isExpoGo ? (expoWebClientId ?? webClientId) : undefined,
    androidClientId:
      !isExpoGo && Platform.OS === "android" ? androidClientId : undefined,
    iosClientId: !isExpoGo && Platform.OS === "ios" ? iosClientId : undefined,
    webClientId: Platform.OS === "web" ? webClientId : undefined,
    scopes: ["profile", "email", "openid"],
    redirectUri: computedRedirect,
  });

  // Helpful runtime logs
  React.useEffect(() => {
    console.log("[Google] appOwnership:", Constants.appOwnership);
    console.log("[Google] platform:", Platform.OS);
    console.log("[Google] redirectUri:", computedRedirect);
    console.log("[Google] clientIds:", {
      clientId: isExpoGo ? (expoWebClientId ?? webClientId) : undefined,
      androidClientId:
        !isExpoGo && Platform.OS === "android" ? androidClientId : undefined,
      iosClientId:
        !isExpoGo && Platform.OS === "ios" ? iosClientId : undefined,
      webClientId: Platform.OS === "web" ? webClientId : undefined,
    });
  }, [
    computedRedirect,
    isExpoGo,
    androidClientId,
    iosClientId,
    webClientId,
    expoWebClientId,
  ]);

  // Handle Google callback → sign into Firebase (or link)
  React.useEffect(() => {
    (async () => {
      if (!response) return;

      if (response.type === "error") {
        // Normalize any error into a string for setError
        const anyResp: any = response;
        const desc =
          anyResp?.params?.error_description ??
          anyResp?.error?.message ??
          anyResp?.error ??
          "unknown_error";
        setError(String(desc));
        console.warn(
          "[Google] OAuth error:",
          desc,
          "full:",
          JSON.stringify(response)
        );
        return;
      }

      if (response.type !== "success") return;

      try {
        setBusy(true);
        setError(null);

        const { idToken, accessToken } = response.authentication ?? {};
        if (!idToken && !accessToken) {
          throw new Error("Google did not return tokens");
        }

        const shouldLink =
          mode === "link" || (mode === "auto" && auth.currentUser?.isAnonymous);

        if (shouldLink) {
          if (!auth.currentUser) throw new Error("No current user to link");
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

  // Launch Google sign-in
  const signIn = async () => {
    const missing =
      (Platform.OS === "android" && !isExpoGo && !androidClientId) ||
      (Platform.OS === "ios" && !isExpoGo && !iosClientId) ||
      (isExpoGo && !(expoWebClientId || webClientId));

    if (missing) {
      setError(
        isExpoGo
          ? "Missing GOOGLE_EXPO_CLIENT_ID (or GOOGLE_WEB_CLIENT_ID) in expo.extra"
          : Platform.OS === "android"
          ? "Missing GOOGLE_ANDROID_CLIENT_ID in expo.extra"
          : "Missing GOOGLE_IOS_CLIENT_ID in expo.extra"
      );
      return;
    }

    setError(null);
    setBusy(true);
    try {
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
