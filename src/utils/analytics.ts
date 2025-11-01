// src/utils/analytics.ts
/**
 * Wardrobe Savvy — Analytics (Optional Providers, No Type Imports)
 * ----------------------------------------------------------------
 * - Console logger in dev (always on)
 * - Auto-detects Firebase (expo-firebase-analytics) if present
 * - Auto-detects Amplitude (@amplitude/analytics-react-native) if present
 * - No type-only imports that force TS to resolve optional packages
 */

import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type EventProps = Record<string, unknown>;
export type UserProps = Record<string, unknown>;

type Provider = {
  name: string;
  init: () => Promise<void> | void;
  identify: (userId: string | null, traits?: UserProps) => Promise<void> | void;
  setUserProperties: (props: UserProps) => Promise<void> | void;
  screen: (name: string, params?: EventProps) => Promise<void> | void;
  track: (event: string, params?: EventProps) => Promise<void> | void;
  flush?: () => Promise<void> | void;
  optOut?: (disabled: boolean) => Promise<void> | void;
};

type TimerMap = Map<string, number>;

/* -------------------------------------------------------------------------- */
/* Config                                                                      */
/* -------------------------------------------------------------------------- */

const STORAGE_KEYS = {
  anonId: "@ws:analytics:anonId",
  optedOut: "@ws:analytics:optedOut",
};

const ENV = {
  APP_ENV: process.env.EXPO_PUBLIC_ENV || process.env.NODE_ENV || "development",
  AMPLITUDE_KEY: process.env.EXPO_PUBLIC_AMPLITUDE_API_KEY || "",
};

const IS_DEV = ENV.APP_ENV !== "production";

/* -------------------------------------------------------------------------- */
/* Utilities                                                                   */
/* -------------------------------------------------------------------------- */

function uuid4(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function now(): number {
  return Date.now();
}

function baseParams(params?: EventProps): EventProps {
  return {
    ...params,
    platform: Platform.OS,
    userId: userId ?? null,
    anonymousId: anonId ?? null,
    app_env: ENV.APP_ENV,
    ts: Date.now(),
  };
}

async function ensureInit() {
  if (!initialized) await init();
}

/* Safe require that never throws at type-check time */
function safeRequire(name: string): any {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require(name);
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* State & Provider registry                                                   */
/* -------------------------------------------------------------------------- */

let initialized = false;
let providers: Provider[] = [];
let anonId: string | null = null;
let userId: string | null = null;
let optedOut = false;
const timers: TimerMap = new Map();

/* -------------------------------------------------------------------------- */
/* Console provider (always available)                                         */
/* -------------------------------------------------------------------------- */

const ConsoleProvider: Provider = {
  name: "console",
  init: () => {},
  identify: (uid, traits) => {
    if (!IS_DEV) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][identify] userId=${uid ?? "anon"} traits=`, traits ?? {});
  },
  setUserProperties: (props) => {
    if (!IS_DEV) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][userprops]`, props);
  },
  screen: (name, params) => {
    if (!IS_DEV) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][screen] ${name}`, params ?? {});
  },
  track: (event, params) => {
    if (!IS_DEV) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][event] ${event}`, params ?? {});
  },
  flush: () => {},
  optOut: () => {},
};

/* -------------------------------------------------------------------------- */
/* Firebase provider (auto-detected)                                           */
/* -------------------------------------------------------------------------- */

function buildFirebaseProvider(): Provider | null {
  const FirebaseAnalytics: any = safeRequire("expo-firebase-analytics");
  if (!FirebaseAnalytics) return null;

  const p: Provider = {
    name: "firebase",
    init: async () => {},
    identify: async (uid, traits) => {
      await FirebaseAnalytics.setUserId(uid ?? null);
      if (traits && Object.keys(traits).length > 0) {
        const stringified: Record<string, string> = {};
        for (const [k, v] of Object.entries(traits)) {
          if (v === undefined || v === null) continue;
          const t = typeof v;
          if (t === "string" || t === "number" || t === "boolean") {
            stringified[k] = String(v);
          }
        }
        if (Object.keys(stringified).length > 0) {
          await FirebaseAnalytics.setUserProperties(stringified);
        }
      }
    },
    setUserProperties: async (props) => {
      const stringified: Record<string, string> = {};
      for (const [k, v] of Object.entries(props || {})) {
        if (v === undefined || v === null) continue;
        const t = typeof v;
        if (t === "string" || t === "number" || t === "boolean") {
          stringified[k] = String(v);
        }
      }
      if (Object.keys(stringified).length > 0) {
        await FirebaseAnalytics.setUserProperties(stringified);
      }
    },
    screen: async (name, params) => {
      await FirebaseAnalytics.setCurrentScreen(name);
      if (params && Object.keys(params).length > 0) {
        await FirebaseAnalytics.logEvent("screen_view_params", {
          screen_name: name,
          ...params,
        });
      }
    },
    track: async (event, params) => {
      const normalized = event.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 40);
      await FirebaseAnalytics.logEvent(normalized, params ?? {});
    },
    flush: async () => {},
  };
  return p;
}

/* -------------------------------------------------------------------------- */
/* Amplitude provider (auto-detected) — uses `any` via safeRequire            */
/* -------------------------------------------------------------------------- */

function buildAmplitudeProvider(): Provider | null {
  const Amplitude: any = safeRequire("@amplitude/analytics-react-native");
  if (!Amplitude) return null;
  const apiKey = ENV.AMPLITUDE_KEY;
  if (!apiKey) return null;

  const p: Provider = {
    name: "amplitude",
    init: async () => {
      Amplitude.init(apiKey, {
        appVersion: undefined,
        flushIntervalMillis: 10_000,
        minIdLength: 10,
      });
    },
    identify: async (uid, traits) => {
      if (uid) {
        Amplitude.setUserId(uid);
      } else {
        Amplitude.reset();
      }
      if (traits && Object.keys(traits).length > 0) {
        const Identify = new Amplitude.Identify();
        for (const [k, v] of Object.entries(traits)) {
          if (v === undefined || v === null) continue;
          Identify.set(k, v);
        }
        Amplitude.identify(Identify);
      }
    },
    setUserProperties: async (props) => {
      if (!props || Object.keys(props).length === 0) return;
      const Identify = new Amplitude.Identify();
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null) continue;
        Identify.set(k, v);
      }
      Amplitude.identify(Identify);
    },
    screen: async (name, params) => {
      Amplitude.logEvent("screen_view", { screen_name: name, ...params });
    },
    track: async (event, params) => {
      Amplitude.logEvent(event, params ?? {});
    },
    flush: async () => {},
    optOut: async (disabled) => {
      Amplitude.setOptOut(disabled);
    },
  };
  return p;
}

/* -------------------------------------------------------------------------- */
/* Core initialization                                                         */
/* -------------------------------------------------------------------------- */

async function loadAnonId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(STORAGE_KEYS.anonId);
    if (existing) return existing;
    const id = uuid4();
    await AsyncStorage.setItem(STORAGE_KEYS.anonId, id);
    return id;
  } catch {
    return uuid4();
  }
}

async function loadOptOut(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(STORAGE_KEYS.optedOut);
    return v === "1";
  } catch {
    return false;
  }
}

export async function init() {
  if (initialized) return;
  initialized = true;

  anonId = await loadAnonId();
  optedOut = await loadOptOut();

  providers = [ConsoleProvider];

  const fb = buildFirebaseProvider();
  if (fb) providers.push(fb);

  const amp = buildAmplitudeProvider();
  if (amp) providers.push(amp);

  await Promise.allSettled(providers.map((p) => p.init?.()));
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                  */
/* -------------------------------------------------------------------------- */

export async function identify(uid: string | null, traits?: UserProps) {
  await ensureInit();
  userId = uid;
  if (optedOut) return;
  await Promise.allSettled(providers.map((p) => p.identify(uid, traits)));
}

export async function setUserProperties(props: UserProps) {
  await ensureInit();
  if (optedOut) return;
  await Promise.allSettled(providers.map((p) => p.setUserProperties(props)));
}

export async function screen(name: string, params?: EventProps) {
  await ensureInit();
  if (optedOut) return;
  await Promise.allSettled(providers.map((p) => p.screen(name, baseParams(params))));
}

export async function track(event: string, params?: EventProps) {
  await ensureInit();
  if (optedOut) return;
  await Promise.allSettled(providers.map((p) => p.track(event, baseParams(params))));
}

export async function flush() {
  await ensureInit();
  await Promise.allSettled(providers.map((p) => p.flush?.()));
}

export async function optOutAll(disableTracking: boolean) {
  await ensureInit();
  optedOut = disableTracking;
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.optedOut, disableTracking ? "1" : "0");
  } catch {}
  await Promise.allSettled(providers.map((p) => p.optOut?.(disableTracking)));
}

/* ----- Event timing -------------------------------------------------------- */

export function timeStart(key: string) {
  timers.set(key, now());
}

export function timeEnd(key: string, eventName: string, params?: EventProps) {
  const start = timers.get(key);
  timers.delete(key);
  if (start) {
    const durationMs = now() - start;
    track(eventName, { ...(params ?? {}), duration_ms: durationMs });
  } else {
    track(eventName, params);
  }
}

/* -------------------------------------------------------------------------- */
/* Onboarding helpers                                                          */
/* -------------------------------------------------------------------------- */

export function onboarding_start(p: { version: number }) {
  track("onboarding_start", p);
}

export function onboarding_step_view(p: { step: number; id: string; type: string }) {
  track("onboarding_step_view", p);
}

export function onboarding_step_answer(p: {
  id: string;
  type: "text" | "number" | "multi" | "single";
  value_kind: "text" | "number" | "multi" | "single";
}) {
  track("onboarding_step_answer", p);
}

export function onboarding_results_view(p: { persona: string }) {
  track("onboarding_results_view", p);
}

export function onboarding_complete(p: { persona: string }) {
  track("onboarding_complete", p);
}

export function onboarding_paywall_open(p: { from: "results" | "tutorial_end" | "settings" | string; persona?: string }) {
  track("onboarding_paywall_open", p);
}
