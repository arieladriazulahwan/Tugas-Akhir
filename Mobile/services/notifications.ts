import {
  AndroidImportance,
  AndroidNotificationPriority,
  SchedulableTriggerInputTypes,
  cancelAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from "expo-notifications";
import { Platform } from "react-native";
import type { ReminderRecord } from "@/types/document";
import { daysUntil, formatDate } from "@/utils/documents";

const ANDROID_CHANNEL_ID = "pindaimasa-reminders";

let handlerConfigured = false;

export function initializeNotificationsHandler(): void {
  if (handlerConfigured || Platform.OS === "web") return;
  handlerConfigured = true;

  setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && "Notification" in window) {
      if (window.Notification.permission === "granted") return true;
      if (window.Notification.permission !== "denied") {
        const perm = await window.Notification.requestPermission();
        return perm === "granted";
      }
    }
    return false;
  }

  if (Platform.OS === "android") {
    await setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: "Pengingat Dokumen PindaiMasa",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#176B5B",
    });
  }

  const existing = await getPermissionsAsync();
  if (existing.granted) return true;

  const requested = await requestPermissionsAsync();
  return requested.granted;
}

export async function syncDeviceScheduledNotifications(
  reminders: ReminderRecord[],
  enabled: boolean
): Promise<number> {
  if (Platform.OS === "web") return 0;

  try {
    await cancelAllScheduledNotificationsAsync();
    if (!enabled) return 0;

    const granted = await ensureNotificationPermissions();
    if (!granted) return 0;

    const now = new Date();
    const upcoming = reminders
      .filter((r) => r.status === "PENDING")
      .slice(0, 40); // Batasi jadwal OS agar tetap ringan di Android

    let scheduledCount = 0;

    for (const rem of upcoming) {
      const [year, month, day] = rem.reminderDate.split("-").map(Number);
      if (!year || !month || !day) continue;

      const triggerDate = new Date(year, month - 1, day, 8, 0, 0);
      if (triggerDate <= now) {
        continue;
      }

      const diffToDue = daysUntil(rem.dueDate);
      const urgency =
        diffToDue < 0
          ? `Terlambat ${Math.abs(diffToDue)} hari`
          : diffToDue === 0
          ? "Jatuh tempo hari ini!"
          : `${diffToDue} hari menuju jatuh tempo`;

      await scheduleNotificationAsync({
        content: {
          title: `Pengingat ${rem.category}: ${rem.documentTitle}`,
          body: `${rem.kind} (${urgency}). Target: ${formatDate(rem.dueDate)}.`,
          data: {
            documentId: rem.documentId,
            reminderId: rem.id,
          },
          ...(Platform.OS === "android"
            ? {
                priority: AndroidNotificationPriority.HIGH,
                color: "#176B5B",
              }
            : {}),
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
          ...(Platform.OS === "android"
            ? { channelId: ANDROID_CHANNEL_ID }
            : {}),
        },
      });
      scheduledCount += 1;
    }

    return scheduledCount;
  } catch (err) {
    console.warn("Gagal menyinkronkan notifikasi lokal:", err);
    return 0;
  }
}
