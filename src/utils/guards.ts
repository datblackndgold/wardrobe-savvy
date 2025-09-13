// src/utils/guards.ts
import { auth } from "../firebase";

export function isGuest(): boolean {
  return !!auth.currentUser?.isAnonymous;
}

export function requireFullAccountOrThrow() {
  if (!auth.currentUser) {
    throw new Error("Not signed in.");
  }
  if (auth.currentUser.isAnonymous) {
    throw new Error("Upgrade required"); // we key off this message in UIs
  }
}
