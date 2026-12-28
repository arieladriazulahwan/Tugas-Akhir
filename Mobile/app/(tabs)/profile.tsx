import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  Alert,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import Colors from "@/constants/Colors";
import { useAppData } from "@/context/AppDataContext";
import { ensureNotificationPermissions } from "@/services/notifications";

export default function ProfileScreen() {
  const router = useRouter();
  const {
    user,
    isOfflineDemo,
    scheduledNotificationCount,
    remindersEnabled,
    setRemindersEnabled,
    compactView,
    setCompactView,
    signOut,
  } = useAppData();

  const handleToggleReminders = async (val: boolean) => {
    if (val) {
      await ensureNotificationPermissions();
    }
    setRemindersEnabled(val);
  };

  const handleLogout = () => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm("Keluar dari akun PindaiMasa saat ini?")) {
        void signOut();
      }
      return;
    }

    Alert.alert(
      "Keluar Akun",
      "Sesi JWT dan jadwal notifikasi lokal akun ini akan dibersihkan.",
      [
        { text: "Batal", style: "cancel" },
        { text: "Keluar", style: "destructive", onPress: () => void signOut() },
      ]
    );
  };

  const initial = user?.name?.trim().charAt(0).toUpperCase() || "P";

  return (
    <ScreenContainer>
      <Text style={styles.title}>Profil & Pengaturan</Text>
      <Text style={styles.subtitle}>
        Pengaturan akun, notifikasi pengingat, dan preferensi PindaiMasa.
      </Text>

      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initial}</Text>
        </View>
        <Text style={styles.name}>{user?.name || "Pengguna PindaiMasa"}</Text>
        <Text style={styles.email}>{user?.email || "-"}</Text>
        <View
          style={[
            styles.modeTag,
            isOfflineDemo ? styles.tagDemo : styles.tagVerified,
          ]}
        >
          <Text
            style={[
              styles.modeTagText,
              isOfflineDemo ? styles.tagDemoText : styles.tagVerifiedText,
            ]}
          >
            {isOfflineDemo
              ? "Mode Demo Lokal"
              : "Akun Terverifikasi"}
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Notifikasi & Tampilan</Text>
      <PreferenceRow
        icon="notifications-outline"
        title="Pengingat masa berlaku"
        description={`Aktif (${scheduledNotificationCount} notifikasi terjadwal di perangkat)`}
        value={remindersEnabled}
        onValueChange={handleToggleReminders}
      />
      <PreferenceRow
        icon="phone-portrait-outline"
        title="Tampilan kartu ringkas"
        description="Gunakan jarak kartu yang lebih padat di daftar dokumen."
        value={compactView}
        onValueChange={setCompactView}
      />

      <Text style={styles.sectionTitle}>Informasi & Panduan</Text>
      <TouchableOpacity
        onPress={() => router.push("/guide")}
        style={styles.guideLinkCard}
      >
        <Ionicons name="book-outline" size={20} color={Colors.primary} />
        <Text style={styles.guideLinkText}>
          Buka Panduan Resmi SIM, STNK, & SPPT PBB
        </Text>
        <Ionicons name="chevron-forward" size={18} color={Colors.muted} />
      </TouchableOpacity>

      <View style={styles.methodBox}>
        <View style={styles.methodRow}>
          <Ionicons
            name="analytics-outline"
            size={18}
            color={Colors.primary}
          />
          <Text style={styles.methodTitle}>
            Teknologi: OCR + Levenshtein Distance
          </Text>
        </View>
        <Text style={styles.methodBody}>
          Sistem menggabungkan prapemrosesan citra Sharp, pengenalan karakter
          Tesseract OCR (ind+eng), pemilah peran tanggal 4 kelas, dan
          pencocokan label Dual-Metric Levenshtein Distance (τs = 0,75) serta
          Regular Expression untuk ekstraksi informasi SIM, STNK, dan SPPT PBB.
        </Text>
      </View>

      <View style={styles.privacy}>
        <Ionicons
          name="shield-checkmark-outline"
          size={20}
          color={Colors.primary}
        />
        <Text style={styles.privacyText}>
          Keamanan & Privasi: Citra pindai dihapus langsung di server (unlink)
          setelah OCR selesai dan token disimpan terenkripsi.
        </Text>
      </View>

      <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
        <Ionicons name="log-out-outline" size={18} color={Colors.danger} />
        <Text style={styles.logoutText}>
          {isOfflineDemo ? "Keluar Mode Demo / Masuk Akun" : "Keluar Akun"}
        </Text>
      </TouchableOpacity>
    </ScreenContainer>
  );
}

function PreferenceRow({
  icon,
  title,
  description,
  value,
  onValueChange,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.preference}>
      <View style={styles.prefIcon}>
        <Ionicons name={icon} size={20} color={Colors.primary} />
      </View>
      <View style={styles.prefCopy}>
        <Text style={styles.prefTitle}>{title}</Text>
        <Text style={styles.prefDescription}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: Colors.border, true: "#A6D4C7" }}
        thumbColor={value ? Colors.primary : "#F4F4F4"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: Colors.text, fontSize: 25, fontWeight: "800" },
  subtitle: {
    marginTop: 6,
    color: Colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  profileCard: {
    alignItems: "center",
    padding: 20,
    marginTop: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primaryLight,
  },
  avatarText: { color: Colors.primary, fontSize: 26, fontWeight: "800" },
  name: { marginTop: 12, color: Colors.text, fontSize: 16, fontWeight: "800" },
  email: { marginTop: 4, color: Colors.muted, fontSize: 13 },
  modeTag: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 10,
    borderRadius: 18,
  },
  tagVerified: { backgroundColor: Colors.primaryLight },
  tagVerifiedText: { color: Colors.primary, fontSize: 11, fontWeight: "700" },
  tagDemo: { backgroundColor: "#FFF4E3" },
  tagDemoText: { color: Colors.warning, fontSize: 11, fontWeight: "700" },
  modeTagText: {},
  sectionTitle: {
    marginTop: 22,
    marginBottom: 10,
    color: Colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  preference: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    marginBottom: 9,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  prefIcon: {
    width: 40,
    height: 40,
    marginRight: 11,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primaryLight,
  },
  prefCopy: { flex: 1 },
  prefTitle: { color: Colors.text, fontSize: 13, fontWeight: "700" },
  prefDescription: {
    marginTop: 3,
    color: Colors.muted,
    fontSize: 11,
    lineHeight: 16,
  },
  guideLinkCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  guideLinkText: {
    flex: 1,
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  methodBox: {
    padding: 14,
    marginTop: 11,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  methodRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  methodTitle: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  methodBody: {
    color: Colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  privacy: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    marginTop: 11,
    borderRadius: 14,
    backgroundColor: Colors.primaryLight,
  },
  privacyText: {
    flex: 1,
    color: Colors.primaryDark,
    fontSize: 12,
    lineHeight: 18,
  },
  logoutBtn: {
    marginTop: 22,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#FCECEC",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  logoutText: {
    color: Colors.danger,
    fontSize: 14,
    fontWeight: "700",
  },
});
