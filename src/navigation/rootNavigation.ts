// src/navigation/rootNavigation.ts
import {
  createNavigationContainerRef,
  CommonActions,
  StackActions,
} from "@react-navigation/native";
import type { RootStackParamList } from "./types";

/** Global ref used by <NavigationContainer ref={navigationRef} /> */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/**
 * We keep our own “ready” flag that’s flipped by NavigationContainer.onReady.
 * This avoids race conditions where navigationRef.isReady() may be true but
 * the tree hasn’t fully mounted yet.
 */
let _ready = false;

/** Call this inside <NavigationContainer onReady> */
export function markNavReady() {
  _ready = true;
}

/** Convenience readiness check used across the app */
export const isNavReady = () => _ready && navigationRef.isReady();

type RouteName = keyof RootStackParamList;
type ParamsFor<R extends RouteName> = RootStackParamList[R];

/**
 * navigate(name) or navigate(name, params)
 * Uses object-payload form to dodge strict tuple typings that caused
 * "[never, never] is not assignable to never" errors.
 */
export function navigate<R extends RouteName>(name: R): void;
export function navigate<R extends RouteName>(name: R, params: ParamsFor<R>): void;
export function navigate<R extends RouteName>(name: R, params?: ParamsFor<R>) {
  if (!isNavReady()) return;

  const payload: { name: string; params?: unknown } = { name: String(name) };
  if (params !== undefined) payload.params = params as unknown;

  navigationRef.dispatch(CommonActions.navigate(payload as any));
}

/** Replace current route with another */
export function replace<R extends RouteName>(name: R, params?: ParamsFor<R>) {
  if (!isNavReady()) return;
  navigationRef.dispatch(StackActions.replace(String(name), params as any));
}

/** Push a new route on top of the stack */
export function push<R extends RouteName>(name: R, params?: ParamsFor<R>) {
  if (!isNavReady()) return;
  navigationRef.dispatch(StackActions.push(String(name), params as any));
}

/** Go back if possible */
export function goBack() {
  if (navigationRef.canGoBack()) navigationRef.goBack();
}

/** Reset the whole stack to a single route */
export function resetTo<R extends RouteName>(name: R, params?: ParamsFor<R>) {
  if (!isNavReady()) return;
  navigationRef.dispatch(
    CommonActions.reset({
      index: 0,
      routes: [{ name: String(name) as any, params: params as any }],
    })
  );
}

/** Check if the root navigator currently knows about a route name */
export function hasRoute(name: RouteName): boolean {
  if (!isNavReady()) return false;
  try {
    // Not all types expose routeNames; access defensively.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const state: any = navigationRef.getRootState?.();
    const routeNames: unknown = state?.routeNames;
    return Array.isArray(routeNames)
      ? routeNames.includes(String(name))
      : false;
  } catch {
    return false;
  }
}

/** Get current route name (useful for analytics) */
export function getCurrentRouteName(): string | undefined {
  try {
    return navigationRef.getCurrentRoute()?.name;
  } catch {
    return undefined;
  }
}
