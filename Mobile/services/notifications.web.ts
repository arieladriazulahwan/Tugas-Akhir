import type { ReminderRecord } from "@/types/document";

export function initializeNotificationsHandler(): void {
  // Tidak menggunakan expo-notifications di web/SSR untuk menghindari listener warning.
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (typeof window !== "undefined" && "Notification" in window) {
    if (window.Notification.permission === "granted") return true;
    if (window.Notification.permission !== "denied") {
      const perm = await window.Notification.requestPermission();
      return perm === "granted";
    }
  }
  return false;
}

export async function syncDeviceScheduledNotifications(
  _reminders: ReminderRecord[],
  _enabled: boolean
): Promise<number> {
  // Penjadwalan alarm latar belakang Android berjalan di native via notifications.ts.
  return 0;
}
