import type { ReminderRecord } from "@/types/document";
import { formatDate } from "@/utils/documents";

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

export async function triggerTestLocalNotification(
  nextReminder?: ReminderRecord
): Promise<{ delivered: boolean; detail: string }> {
  const title = nextReminder
    ? `Pengingat PindaiMasa: ${nextReminder.documentTitle}`
    : "PindaiMasa · Uji Notifikasi Berhasil";
  const body = nextReminder
    ? `${nextReminder.kind} — Jatuh tempo ${formatDate(nextReminder.dueDate)}.`
    : "Sistem pengingat masa berlaku dokumen (SIM, STNK, & SPPT PBB) aktif.";

  const granted = await ensureNotificationPermissions();
  if (granted && typeof window !== "undefined" && "Notification" in window) {
    new window.Notification(title, { body });
    return { delivered: true, detail: "Notifikasi web ditampilkan." };
  }
  return { delivered: false, detail: body };
}
