import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ReminderCard } from "@/components/reminders/ReminderCard";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import { EmptyState } from "@/components/ui/EmptyState";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import Colors from "@/constants/Colors";
import { useAppData } from "@/context/AppDataContext";

const filters = ["Semua", "Mendatang", "Terkirim"] as const;

export default function RemindersScreen() {
  const router = useRouter();
  const {
    reminders,
    remindersEnabled,
    scheduledNotificationCount,
    refreshAll,
    markDueRemindersSent,
    sendTestNotification,
  } = useAppData();
  const [filter, setFilter] = useState<(typeof filters)[number]>("Semua");
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const filteredReminders = useMemo(
    () =>
      reminders.filter((r) => {
        if (filter === "Mendatang") return r.status === "PENDING";
        if (filter === "Terkirim") return r.status === "SENT";
        return true;
      }),
    [reminders, filter]
  );

  const handleMarkDue = async () => {
    try {
      const updated = await markDueRemindersSent();
      Alert.alert(
        "Sinkronisasi Pengingat",
        `${updated} jadwal pengingat jatuh tempo ditandai sebagai terkirim (SENT).`
      );
    } catch (err) {
      Alert.alert(
        "Gagal Sinkronisasi",
        err instanceof Error ? err.message : "Terjadi kesalahan."
      );
    }
  };

  const handleTestNotif = async () => {
    const res = await sendTestNotification();
    Alert.alert("Notifikasi Pengingat", res.detail);
  };

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={onRefresh}>
      <Text style={styles.title}>Jadwal Pengingat</Text>
      <Text style={styles.subtitle}>
        Jarak aktif ≤ 1 tahun (H-30, H-14, harian H-7 s.d. H-1, Hari-H, serta H+1..H+7 & mingguan).
      </Text>

      <View style={styles.summary}>
        <View>
          <Text style={styles.summaryValue}>{filteredReminders.length}</Text>
          <Text style={styles.summaryLabel}>
            jadwal ditampilkan · {scheduledNotificationCount} notifikasi aktif di OS
          </Text>
        </View>
        <TouchableOpacity onPress={handleMarkDue} style={styles.syncChip}>
          <Text style={styles.syncChipText}>Tandai Jatuh Tempo</Text>
        </TouchableOpacity>
      </View>

      <CategoryFilter
        options={filters}
        value={filter}
        onChange={(value) => setFilter(value as (typeof filters)[number])}
      />

      <View style={styles.testNotifWrap}>
        <SecondaryButton
          title="Uji Notifikasi Perangkat Sekarang"
          onPress={handleTestNotif}
        />
      </View>

      <View style={styles.list}>
        {!remindersEnabled ? (
          <EmptyState
            title="Pengingat dinonaktifkan"
            description="Aktifkan kembali pengingat notifikasi melalui halaman Profil."
          />
        ) : filteredReminders.length ? (
          filteredReminders.map((reminder) => (
            <ReminderCard
              key={reminder.id}
              reminder={reminder}
              onPress={() =>
                router.push({
                  pathname: "/document-detail/[id]",
                  params: { id: reminder.documentId },
                })
              }
            />
          ))
        ) : (
          <EmptyState
            title="Belum ada jadwal pengingat"
            description="Tambahkan dokumen SIM, STNK, atau SPPT PBB untuk menghasilkan jadwal otomatis (dokumen seumur hidup seperti KTP-el berada di luar cakupan)."
          />
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { color: Colors.text, fontSize: 25, fontWeight: "800" },
  subtitle: {
    marginTop: 6,
    color: Colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 15,
    marginTop: 18,
    marginBottom: 14,
    borderRadius: 16,
    backgroundColor: Colors.primaryLight,
    gap: 10,
  },
  summaryValue: { color: Colors.text, fontSize: 22, fontWeight: "800" },
  summaryLabel: { color: Colors.muted, fontSize: 11, marginTop: 2 },
  syncChip: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  syncChipText: { color: Colors.primary, fontSize: 11, fontWeight: "700" },
  testNotifWrap: { marginTop: 12 },
  list: { marginTop: 14 },
});
