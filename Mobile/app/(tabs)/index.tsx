import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { DocumentCard } from "@/components/dashboard/DocumentCard";
import { StatCard } from "@/components/dashboard/StatCard";
import { ReminderCard } from "@/components/reminders/ReminderCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import { SectionHeader } from "@/components/ui/SectionHeader";
import Colors from "@/constants/Colors";
import { useAppData } from "@/context/AppDataContext";
import { getDocumentStatus } from "@/utils/documents";

export default function DashboardScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const {
    user,
    isOfflineDemo,
    documents,
    reminders,
    remindersEnabled,
    compactView,
    refreshAll,
  } = useAppData();

  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const activeCount = documents.filter(
    (d) => getDocumentStatus(d) === "Aktif"
  ).length;
  const dueSoonCount = documents.filter(
    (d) => getDocumentStatus(d) === "Segera Jatuh Tempo"
  ).length;
  const expiredCount = documents.filter(
    (d) => getDocumentStatus(d) === "Kedaluwarsa"
  ).length;

  const urgentReminders = reminders
    .filter((item) => item.status === "PENDING")
    .slice(0, 3);

  const displayName = user?.name || "Pengguna";
  const initial = displayName.trim().charAt(0).toUpperCase() || "P";

  return (
    <ScreenContainer
      contentStyle={styles.container}
      refreshing={refreshing}
      onRefresh={onRefresh}
    >
      <StatusBar barStyle="dark-content" />

      <View style={styles.header}>
        <View style={styles.headerText}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>PindaiMasa</Text>
            <View
              style={[
                styles.modePill,
                isOfflineDemo ? styles.modeDemoBg : styles.modeLiveBg,
              ]}
            >
              <Text
                style={[
                  styles.modePillText,
                  isOfflineDemo ? styles.modeDemoText : styles.modeLiveText,
                ]}
              >
                {isOfflineDemo ? "Mode Demo Lokal" : "Terhubung"}
              </Text>
            </View>
          </View>
          <Text style={styles.greeting}>Halo, {displayName}</Text>
          <Text style={styles.subtitle}>
            Pantau masa berlaku SIM, STNK, dan SPPT PBB-P2 Anda secara tepat waktu.
          </Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Buka profil"
          style={styles.profileButton}
          onPress={() => router.navigate("/(tabs)/profile")}
        >
          <Text style={styles.initial}>{initial}</Text>
        </TouchableOpacity>
      </View>

      {dueSoonCount > 0 || expiredCount > 0 ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => router.navigate("/(tabs)/documents")}
          style={styles.urgentBanner}
        >
          <Ionicons name="warning-outline" size={22} color={Colors.danger} />
          <View style={styles.urgentCopy}>
            <Text style={styles.urgentTitle}>Perhatian Masa Berlaku!</Text>
            <Text style={styles.urgentText}>
              {dueSoonCount} dokumen segera berakhir (≤30 hari) dan{" "}
              {expiredCount} dokumen telah kedaluwarsa.
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}

      <View style={styles.hero}>
        <View style={styles.heroCopy}>
          <Text style={styles.eyebrow}>KELOLA DOKUMEN PENTING</Text>
          <Text style={styles.heroTitle}>
            Pindai & Pantau{"\n"}Masa Berlaku.
          </Text>
          <Text style={styles.heroSubtitle}>
            Catat data dokumen secara praktis dengan pengingat jatuh tempo tepat waktu.
          </Text>
        </View>
        <Ionicons name="documents-outline" size={46} color="#C7E8DE" />

        <View style={styles.heroActions}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push("/scan")}
            style={styles.heroButtonPrimary}
          >
            <Ionicons name="scan-outline" size={18} color={Colors.primary} />
            <Text style={styles.heroButtonPrimaryText}>Pindai Dokumen</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push("/add-manual")}
            style={styles.heroButtonSecondary}
          >
            <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
            <Text style={styles.heroButtonSecondaryText}>Input Manual</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.stats, width < 380 && styles.statsNarrow]}>
        <StatCard
          label="Total Dokumen"
          value={documents.length}
          caption="SIM, STNK, SPPT PBB"
        />
        <StatCard
          label="Aktif Aman"
          value={activeCount}
          caption="Jatuh tempo >30 hr"
          tone="success"
        />
      </View>

      <View style={[styles.stats, width < 380 && styles.statsNarrow]}>
        <StatCard
          label="Segera Berakhir"
          value={dueSoonCount}
          caption="≤ 30 hari lagi"
          tone="warning"
        />
        <StatCard
          label="Kedaluwarsa"
          value={expiredCount}
          caption="Perlu perpanjangan"
          tone="danger"
        />
      </View>

      <SectionHeader
        title="Dokumen Saya"
        action={
          <TouchableOpacity onPress={() => router.navigate("/(tabs)/documents")}>
            <Text style={styles.link}>Lihat semua</Text>
          </TouchableOpacity>
        }
      />
      {documents.length ? (
        documents.slice(0, 3).map((document) => (
          <DocumentCard
            key={document.id}
            document={document}
            compact={compactView}
            onPress={() =>
              router.push({
                pathname: "/document-detail/[id]",
                params: { id: document.id },
              })
            }
          />
        ))
      ) : (
        <EmptyState
          title="Belum ada dokumen"
          description="Mulai dengan memindai foto atau menambahkan dokumen pertamamu."
          actionTitle="Pindai Dokumen"
          onAction={() => router.push("/scan")}
        />
      )}

      <SectionHeader
        title="Pengingat Terdekat"
        action={
          <TouchableOpacity onPress={() => router.navigate("/(tabs)/reminders")}>
            <Text style={styles.link}>Lihat semua</Text>
          </TouchableOpacity>
        }
      />
      {!remindersEnabled ? (
        <EmptyState
          title="Pengingat dinonaktifkan"
          description="Aktifkan kembali pengingat melalui halaman Profil."
        />
      ) : urgentReminders.length ? (
        urgentReminders.map((item) => (
          <ReminderCard
            key={item.id}
            reminder={item}
            compact
            onPress={() =>
              router.push({
                pathname: "/document-detail/[id]",
                params: { id: item.documentId },
              })
            }
          />
        ))
      ) : (
        <EmptyState
          title="Belum ada jadwal mendatang"
          description="Tambahkan SIM, STNK, atau SPPT PBB untuk mengaktifkan pengingat siklus penuh (jarak aktif ≤ 1 tahun)."
        />
      )}

      <View style={styles.guide}>
        <View style={styles.guideIcon}>
          <Ionicons
            name="information-circle-outline"
            size={22}
            color={Colors.infoText}
          />
        </View>
        <View style={styles.guideCopy}>
          <Text style={styles.guideTitle}>Panduan Resmi Korlantas, Samsat & Bapenda</Text>
          <Text style={styles.guideText}>
            Pelajari syarat perpanjangan SIM (SINAR), pajak STNK (SIGNAL), dan
            pembayaran tahunan SPPT PBB-P2.
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push("/guide")}
          >
            <Text style={styles.guideLink}>Buka Panduan Resmi →</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={styles.footer}>
        PindaiMasa · Pengelola Masa Berlaku Dokumen
      </Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { maxWidth: 1000, paddingTop: 22 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  headerText: { flex: 1 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  brand: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  modePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  modeLiveBg: { backgroundColor: Colors.primaryLight },
  modeLiveText: { color: Colors.primary, fontSize: 10, fontWeight: "700" },
  modeDemoBg: { backgroundColor: "#FFF4E3" },
  modeDemoText: { color: Colors.warning, fontSize: 10, fontWeight: "700" },
  modePillText: {},
  greeting: { marginTop: 8, color: Colors.text, fontSize: 23, fontWeight: "800" },
  subtitle: { marginTop: 4, color: Colors.muted, fontSize: 13, lineHeight: 19 },
  profileButton: {
    width: 48,
    height: 48,
    marginLeft: 12,
    borderRadius: 24,
    backgroundColor: Colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { color: Colors.primary, fontSize: 19, fontWeight: "800" },
  urgentBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 13,
    marginBottom: 16,
    borderRadius: 14,
    backgroundColor: "#FCECEC",
    borderWidth: 1,
    borderColor: "#F5C2C2",
  },
  urgentCopy: { flex: 1 },
  urgentTitle: { color: Colors.danger, fontSize: 13, fontWeight: "800" },
  urgentText: { marginTop: 2, color: "#8C2B2B", fontSize: 12, lineHeight: 17 },
  hero: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 18,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    marginBottom: 14,
  },
  heroCopy: { flex: 1, minWidth: 210, paddingRight: 8 },
  eyebrow: {
    color: "#B9E5D8",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  heroTitle: {
    marginTop: 7,
    color: Colors.surface,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
  },
  heroSubtitle: {
    marginTop: 7,
    color: "#D9EEE8",
    fontSize: 12,
    lineHeight: 18,
  },
  heroActions: {
    width: "100%",
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  heroButtonPrimary: {
    flex: 1,
    minHeight: 46,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: Colors.surface,
  },
  heroButtonPrimaryText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: "800",
  },
  heroButtonSecondary: {
    flex: 1,
    minHeight: 46,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  heroButtonSecondaryText: {
    color: Colors.surface,
    fontSize: 13,
    fontWeight: "700",
  },
  stats: { flexDirection: "row", gap: 10, marginBottom: 10 },
  statsNarrow: { gap: 8 },
  link: { color: Colors.primary, fontSize: 12, fontWeight: "700" },
  guide: {
    flexDirection: "row",
    padding: 16,
    marginTop: 22,
    borderRadius: 17,
    backgroundColor: Colors.infoBackground,
  },
  guideIcon: { marginRight: 11 },
  guideCopy: { flex: 1 },
  guideTitle: { color: Colors.infoText, fontSize: 14, fontWeight: "700" },
  guideText: {
    marginTop: 5,
    color: "#4F6686",
    fontSize: 12,
    lineHeight: 18,
  },
  guideLink: {
    marginTop: 10,
    color: Colors.infoText,
    fontSize: 13,
    fontWeight: "800",
  },
  footer: {
    marginTop: 24,
    color: Colors.muted,
    textAlign: "center",
    fontSize: 11,
  },
});
