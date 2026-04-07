// src/utils/analytics.ts
/**
 * Wardrobe Savvy — Analytics (Expo-Go & Metro-safe)
 * -------------------------------------------------
 * - No native imports (works in Expo Go)
 * - Console logging in non-production
 * - Same API surface as provider-backed version
 *
 * When you’re ready to use native analytics (Firebase/Amplitude),
 * create a separate file like `analytics.providers.ts` and switch your imports
 * in Dev Client builds only. Do NOT reference native package names in this file
 * or Metro will try to resolve them even if you never execute that code.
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
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

const STORAGE_KEYS = {
  anonId: "@ws:analytics:anonId",
  optedOut: "@ws:analytics:optedOut",
};

const ENV = {
  APP_ENV: process.env.EXPO_PUBLIC_ENV || process.env.NODE_ENV || "development",
};

const IS_PROD = ENV.APP_ENV === "production";

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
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

/* -------------------------------------------------------------------------- */
/* State & Provider registry                                                  */
/* -------------------------------------------------------------------------- */

let initialized = false;
let providers: Provider[] = [];
let anonId: string | null = null;
let userId: string | null = null;
let optedOut = false;
const timers: TimerMap = new Map();

/* -------------------------------------------------------------------------- */
/* Console provider (always available)                                        */
/* -------------------------------------------------------------------------- */

const ConsoleProvider: Provider = {
  name: "console",
  init: () => {},
  identify: (uid, traits) => {
    if (IS_PROD) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][identify] userId=${uid ?? "anon"} traits=`, traits ?? {});
  },
  setUserProperties: (props) => {
    if (IS_PROD) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][userprops]`, props);
  },
  screen: (name, params) => {
    if (IS_PROD) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][screen] ${name}`, params ?? {});
  },
  track: (event, params) => {
    if (IS_PROD) return;
    // eslint-disable-next-line no-console
    console.log(`[analytics][event] ${event}`, params ?? {});
  },
  flush: () => {},
  optOut: () => {},
};

/* -------------------------------------------------------------------------- */
/* Core initialization                                                        */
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

  // Expo-Go safe registry (no native providers referenced here)
  providers = [ConsoleProvider];

  await Promise.allSettled(providers.map((p) => p.init?.()));
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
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
/* Onboarding helpers                                                         */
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
