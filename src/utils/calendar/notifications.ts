// src/utils/calendar/notifications.ts
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";

export async function ensureNotificationPermission() {
  if (!Device.isDevice) return { granted: false, reason: "not_device" as const };

  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return { granted: true, reason: "already" as const };

  const req = await Notifications.requestPermissionsAsync();
  return { granted: req.granted, reason: "requested" as const };
}

export function computeReminderTime(startAt: Date, reminderMinutes: number) {
  const ms = startAt.getTime() - reminderMinutes * 60 * 1000;
  return new Date(ms);
}

/**
 * Expo's TS types do not always allow passing a raw Date as the trigger.
 * Convert absolute Date -> seconds from now (TS-safe + reliable across SDKs).
 */
function dateToSecondsTrigger(target: Date) {
  const seconds = Math.floor((target.getTime() - Date.now()) / 1000);

  // Expo requires a positive number of seconds
  return { seconds: Math.max(1, seconds) } as Notifications.NotificationTriggerInput;
}

export async function scheduleOutfitReminder(params: {
  startAt: Date;
  reminderMinutes: number;
  title?: string;
  body?: string;
}) {
  const perm = await ensureNotificationPermission();
  if (!perm.granted) return { ok: false, notificationId: null as string | null };

  const when = computeReminderTime(params.startAt, params.reminderMinutes);

  // If reminder is basically “in the past”, skip
  if (when.getTime() <= Date.now() + 5000) {
    return { ok: false, notificationId: null };
  }

  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: params.title ?? "Wardrobe Savvy Reminder",
      body: params.body ?? "Your scheduled outfit is coming up.",
    },
    trigger: dateToSecondsTrigger(when), // ✅ TS-safe
  });

  return { ok: true, notificationId };
}

export async function cancelReminder(notificationId?: string | null) {
  if (!notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // safe ignore
  }
}
