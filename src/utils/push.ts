// src/utils/push.ts
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import * as Linking from "expo-linking";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { getAuth } from "firebase/auth/cordova";
import { db } from "../firebase.ts";

/** -----------------------------
 * Firestore user settings model
 * ------------------------------
 * users/{uid} fields:
 *  - expoPushToken: string | null
 *  - notifyDailyOutfit: boolean
 *  - notifyLaundry: boolean
 *  - quietHours: { start: string; end: string } // "HH:mm" 24h local
 */
export type QuietHours = { start: string; end: string };

export type UserNotificationSettings = {
  expoPushToken?: string | null;
  notifyDailyOutfit?: boolean;
  notifyLaundry?: boolean;
  quietHours?: QuietHours;
};

const DAILY_OUTFIT_NOTIFICATION_ID = "daily-outfit-8am";
const ANDROID_DEFAULT_CHANNEL_ID = "default";

/** ---------------------------------------
 * Foreground notification behavior (SDK 53/54+ typings)
 * --------------------------------------- */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    // iOS presentation keys required by newer types:
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** Ensure Android notification channel exists (no-op on iOS). */
export async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ANDROID_DEFAULT_CHANNEL_ID, {
    name: "General",
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#FFFFFF",
    sound: undefined,
    showBadge: true,
  });
}

/** Save/merge user notification settings into users/{uid}. */
export async function saveUserSettings(
  uid: string,
  partial: Partial<UserNotificationSettings>
) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, partial as any);
  } else {
    await setDoc(ref, partial as any, { merge: true });
  }
}

/** Read user notification settings. */
export async function getUserSettings(
  uid: string
): Promise<UserNotificationSettings> {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  return (snap.data() as UserNotificationSettings) ?? {};
}

/** Ask user for permissions and get Expo push token. Saves into Firestore. */
export async function registerAndStorePushToken(): Promise<string | null> {
  const auth = getAuth();
  const uid = auth.currentUser?.uid;
  if (!uid) {
    console.warn("registerAndStorePushToken: no authenticated user");
    return null;
  }

  if (!Device.isDevice) {
    console.warn("Push notifications require a physical device");
    await saveUserSettings(uid, { expoPushToken: null });
    return null;
  }

  await ensureAndroidChannel();

  // Check/request permissions
  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;
  if (finalStatus !== "granted") {
    const req = await Notifications.requestPermissionsAsync();
    finalStatus = req.status;
  }
  if (finalStatus !== "granted") {
    console.warn("Permission for notifications NOT granted");
    await saveUserSettings(uid, { expoPushToken: null });
    return null;
  }

  // Get Expo push token (explicit projectId helps on SDK 53+)
  const projectId =
    // @ts-ignore - older Expo types
    Constants?.expoConfig?.extra?.eas?.projectId ??
    // @ts-ignore
    Constants?.easConfig?.projectId ??
    undefined;

  const tokenData = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined
  );
  const token = tokenData?.data ?? null;

  await saveUserSettings(uid, { expoPushToken: token });

  return token;
}

/** Cancel the daily outfit notification (if previously scheduled). */
export async function cancelDailyOutfitNotification() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();

  await Promise.all(
    scheduled
      .filter(
        (req: Notifications.NotificationRequest) =>
          req.identifier === DAILY_OUTFIT_NOTIFICATION_ID
      )
      .map((req: Notifications.NotificationRequest) =>
        Notifications.cancelScheduledNotificationAsync(req.identifier)
      )
  );
}

/** Parse "HH:mm" to {hour, minute}. */
function parseHHmm(hhmm: string): { hour: number; minute: number } {
  const [h, m] = hhmm.split(":").map((s) => parseInt(s, 10));
  return {
    hour: isNaN(h) ? 0 : h,
    minute: isNaN(m) ? 0 : m,
  };
}

/** Returns true if the current local time is within quiet hours. */
export function isWithinQuietHours(q?: QuietHours | null): boolean {
  if (!q?.start || !q?.end) return false;
  const { hour: sh, minute: sm } = parseHHmm(q.start);
  const { hour: eh, minute: em } = parseHHmm(q.end);

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;

  // Quiet hours can wrap past midnight (e.g., 22:00–06:00)
  if (endMins >= startMins) {
    return nowMins >= startMins && nowMins < endMins;
  } else {
    return nowMins >= startMins || nowMins < endMins;
  }
}

/**
 * Schedule a daily local notification at the given hour/minute (default 08:00).
 * Includes a deep link in `data.deepLink` to open OutfitSuggestions.
 * Will not schedule if permissions denied.
 */
export async function scheduleDailyOutfitNotification(hour = 8, minute = 0) {
  const auth = getAuth();
  const uid = auth.currentUser?.uid;
  if (!uid) {
    console.warn("scheduleDailyOutfitNotification: no authenticated user");
    return;
  }

  // Ensure permissions
  const perms = await Notifications.getPermissionsAsync();
  if (perms.status !== "granted") {
    console.warn("scheduleDailyOutfitNotification: permission not granted");
    return;
  }

  await ensureAndroidChannel();
  await cancelDailyOutfitNotification();

  // Build deep link to OutfitSuggestionsScreen
  const deepLink =
    Linking.createURL("suggestions", { scheme: "wardrobesavvy" }) + "?source=daily";

  // ✅ Use the typed consts expected by your version of expo-notifications
  const trigger: Notifications.DailyTriggerInput = {
    type: Notifications.SchedulableTriggerInputTypes.DAILY,
    hour,
    minute,
    // channelId supported on Android
    channelId: Platform.OS === "android" ? ANDROID_DEFAULT_CHANNEL_ID : undefined,
  };

  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_OUTFIT_NOTIFICATION_ID,
    content: {
      title: "Your AI-picked outfit is ready 👗",
      body: "Tap to view today’s suggestions.",
      data: { deepLink, source: "daily-outfit" },
      sound: undefined,
    },
    trigger,
  });

  await saveUserSettings(uid, { notifyDailyOutfit: true });
}

/** Convenience: register token and (re)schedule 8am if toggled on in Firestore. */
export async function initPushFlow() {
  const auth = getAuth();
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  await registerAndStorePushToken();

  const settings = await getUserSettings(uid);
  if (settings.notifyDailyOutfit) {
    await scheduleDailyOutfitNotification(8, 0);
  } else {
    await cancelDailyOutfitNotification();
  }
}

/** Quick helper for permission status (to drive an in-app banner). */
export async function getPermissionStatus(): Promise<
  "granted" | "denied" | "undetermined"
> {
  const p = await Notifications.getPermissionsAsync();
  return p.status;
}

/* -------------------------------------------
 * OPTIONAL: Laundry weekly reminders (typed)
 * ------------------------------------------- */

const LAUNDRY_PREFIX = "laundry-";

/** Schedule weekly laundry reminders on selected days (0=Sun..6=Sat). */
export async function scheduleLaundryReminders(
  daysOfWeek: number[] = [6], // default Saturday
  hour = 17,
  minute = 0
) {
  const perms = await Notifications.getPermissionsAsync();
  if (perms.status !== "granted") return;

  await ensureAndroidChannel();
  await cancelLaundryReminders();

  // Expo weekly trigger uses 1..7 (1=Sun .. 7=Sat)
  const toExpoWeekday = (dow0to6: number) => {
    const n = ((dow0to6 % 7) + 7) % 7; // normalize
    return n === 0 ? 1 : n + 1; // 0->1(Sun), 1->2(Mon), ..., 6->7(Sat)
  };

  await Promise.all(
    daysOfWeek.map((dow) => {
      const trigger: Notifications.WeeklyTriggerInput = {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: toExpoWeekday(dow),
        hour,
        minute,
        channelId: Platform.OS === "android" ? ANDROID_DEFAULT_CHANNEL_ID : undefined,
      };
      return Notifications.scheduleNotificationAsync({
        identifier: `${LAUNDRY_PREFIX}${dow}`,
        content: {
          title: "Laundry time 👕",
          body: "Quick wash keeps your outfit rotation fresh.",
          data: { source: "laundry" },
        },
        trigger,
      });
    })
  );
}

export async function cancelLaundryReminders() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter((req: Notifications.NotificationRequest) =>
        String(req.identifier).startsWith(LAUNDRY_PREFIX)
      )
      .map((req: Notifications.NotificationRequest) =>
        Notifications.cancelScheduledNotificationAsync(req.identifier)
      )
  );
}
