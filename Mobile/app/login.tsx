import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { FormField } from "@/components/ui/FormField";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import Colors from "@/constants/Colors";
import { FORM_MAX_WIDTH } from "@/constants/Layout";
import { useAppData } from "@/context/AppDataContext";

export default function LoginScreen() {
  const router = useRouter();
  const {
    signIn,
    enterDemoMode,
    apiBaseUrl,
    updateApiBaseUrl,
    isBackendReachable,
  } = useAppData();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(apiBaseUrl);
  const [serverMessage, setServerMessage] = useState("");

  const handleLogin = async () => {
    setError("");
    if (!email.trim() || !password) {
      setError("Masukkan email dan kata sandi terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Login gagal. Periksa koneksi server."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleTestServer = async () => {
    setServerMessage("Memeriksa koneksi backend...");
    const ok = await updateApiBaseUrl(serverUrlDraft);
    setServerMessage(
      ok
        ? "✅ Backend dan database berhasil terhubung!"
        : "⚠️ Server belum terjangkau. Periksa IP atau nyalakan backend (`npm run dev`)."
    );
  };

  const fillDemoUser = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("Password123!");
    setError("");
  };

  return (
    <ScreenContainer contentStyle={styles.container}>
      <View style={styles.hero}>
        <View style={styles.logoBox}>
          <Ionicons name="scan-outline" size={32} color={Colors.surface} />
        </View>
        <Text style={styles.brand}>PindaiMasa</Text>
        <Text style={styles.tagline}>
          Kelola masa berlaku SIM, STNK, dan SPPT PBB dengan OCR, Dual-Metric
          Hybrid Information Extraction & Event Reminder ≤ 1 Tahun
        </Text>
      </View>

      <View style={styles.statusBanner}>
        <View
          style={[
            styles.dot,
            isBackendReachable ? styles.dotOnline : styles.dotOffline,
          ]}
        />
        <Text style={styles.statusText}>
          {isBackendReachable === null
            ? "Memeriksa status server..."
            : isBackendReachable
            ? `Server API Terhubung (${apiBaseUrl})`
            : `Server API Offline (${apiBaseUrl})`}
        </Text>
        <TouchableOpacity
          onPress={() => {
            setServerUrlDraft(apiBaseUrl);
            setShowServerConfig((v) => !v);
          }}
        >
          <Text style={styles.configLink}>Ubah URL</Text>
        </TouchableOpacity>
      </View>

      {showServerConfig ? (
        <View style={styles.serverBox}>
          <FormField
            label="Alamat Backend REST API"
            value={serverUrlDraft}
            onChangeText={setServerUrlDraft}
            placeholder="http://192.168.1.10:4000/api"
            autoCapitalize="none"
          />
          <Text style={styles.hint}>
            Gunakan `http://10.0.2.2:4000/api` untuk Emulator Android atau IP LAN
            komputer (`http://192.168.x.x:4000/api`) untuk HP Android fisik.
          </Text>
          {serverMessage ? (
            <Text style={styles.serverMsg}>{serverMessage}</Text>
          ) : null}
          <SecondaryButton
            title="Simpan & Uji Koneksi Server"
            onPress={handleTestServer}
          />
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Masuk Akun</Text>
        <Text style={styles.cardSub}>
          Setiap akun terisolasi aman dengan token JWT terenkripsi di perangkat.
        </Text>

        <FormField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="budi@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <FormField
          label="Kata Sandi"
          value={password}
          onChangeText={setPassword}
          placeholder="Masukkan kata sandi"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
        />

        <TouchableOpacity
          onPress={() => setShowPassword((v) => !v)}
          style={styles.togglePass}
        >
          <Ionicons
            name={showPassword ? "eye-off-outline" : "eye-outline"}
            size={16}
            color={Colors.primary}
          />
          <Text style={styles.togglePassText}>
            {showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          </Text>
        </TouchableOpacity>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <PrimaryButton
          title="Masuk ke PindaiMasa"
          loading={loading}
          onPress={handleLogin}
          style={styles.loginBtn}
        />

        <View style={styles.demoUsersRow}>
          <Text style={styles.demoUsersLabel}>Isi Cepat Akun Uji Backend:</Text>
          <View style={styles.demoChipRow}>
            <TouchableOpacity
              onPress={() => fillDemoUser("budi@example.com")}
              style={styles.demoChip}
            >
              <Text style={styles.demoChipText}>Akun Budi</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => fillDemoUser("siti@example.com")}
              style={styles.demoChip}
            >
              <Text style={styles.demoChipText}>Akun Siti</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.registerRow}>
          <Text style={styles.registerPrompt}>Belum punya akun?</Text>
          <TouchableOpacity onPress={() => router.push("/register")}>
            <Text style={styles.registerLink}>Daftar Akun Baru</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.offlineCard}>
        <Text style={styles.offlineTitle}>Uji Tanpa Server / Database?</Text>
        <Text style={styles.offlineDesc}>
          Masuk Mode Demo Lokal untuk mencoba seluruh tampilan, simulasi HIE
          Levenshtein, dan penjadwalan pengingat di perangkat.
        </Text>
        <SecondaryButton
          title="Masuk Mode Demo Lokal (Offline)"
          onPress={enterDemoMode}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { maxWidth: FORM_MAX_WIDTH, paddingTop: 28 },
  hero: { alignItems: "center", marginBottom: 20 },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  brand: { color: Colors.primary, fontSize: 26, fontWeight: "800" },
  tagline: {
    marginTop: 6,
    color: Colors.muted,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
    gap: 8,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  dotOnline: { backgroundColor: Colors.success },
  dotOffline: { backgroundColor: Colors.warning },
  statusText: { flex: 1, color: Colors.text, fontSize: 11, fontWeight: "600" },
  configLink: { color: Colors.primary, fontSize: 12, fontWeight: "700" },
  serverBox: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 14,
  },
  hint: { marginTop: 8, marginBottom: 10, color: Colors.muted, fontSize: 11, lineHeight: 16 },
  serverMsg: { marginBottom: 10, color: Colors.primaryDark, fontSize: 12, fontWeight: "600" },
  card: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTitle: { color: Colors.text, fontSize: 20, fontWeight: "800" },
  cardSub: { marginTop: 4, color: Colors.muted, fontSize: 12, lineHeight: 17 },
  togglePass: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
  },
  togglePassText: { color: Colors.primary, fontSize: 12, fontWeight: "600" },
  error: { marginTop: 12, color: Colors.danger, fontSize: 13, fontWeight: "600" },
  loginBtn: { marginTop: 18 },
  demoUsersRow: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  demoUsersLabel: { color: Colors.muted, fontSize: 11, fontWeight: "600" },
  demoChipRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  demoChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: Colors.primaryLight,
  },
  demoChipText: { color: Colors.primary, fontSize: 12, fontWeight: "700" },
  registerRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 18,
  },
  registerPrompt: { color: Colors.muted, fontSize: 13 },
  registerLink: { color: Colors.primary, fontSize: 13, fontWeight: "700" },
  offlineCard: {
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    backgroundColor: Colors.infoBackground,
  },
  offlineTitle: { color: Colors.infoText, fontSize: 14, fontWeight: "700" },
  offlineDesc: {
    marginTop: 4,
    marginBottom: 12,
    color: "#4F6686",
    fontSize: 12,
    lineHeight: 17,
  },
});
