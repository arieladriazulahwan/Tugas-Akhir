import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { AppHeader } from "@/components/navigation/AppHeader";
import { FormField } from "@/components/ui/FormField";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import Colors from "@/constants/Colors";
import { FORM_MAX_WIDTH } from "@/constants/Layout";
import { useAppData } from "@/context/AppDataContext";

export default function RegisterScreen() {
  const router = useRouter();
  const { signUp } = useAppData();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleRegister = async () => {
    setError("");
    if (name.trim().length < 2) {
      setError("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (!email.includes("@")) {
      setError("Masukkan alamat email yang valid.");
      return;
    }
    if (password.length < 6) {
      setError("Kata sandi minimal 6 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      await signUp(name, email, password);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Registrasi gagal. Periksa koneksi backend."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenContainer contentStyle={styles.container}>
      <AppHeader
        title="Daftar Akun Baru"
        subtitle="Buat akun pribadi PindaiMasa yang terisolasi aman."
      />

      <View style={styles.card}>
        <FormField
          label="Nama Lengkap"
          value={name}
          onChangeText={setName}
          placeholder="Contoh: Sandra Zulvikar"
          autoCapitalize="words"
        />

        <FormField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="email@domain.com"
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <FormField
          label="Kata Sandi"
          value={password}
          onChangeText={setPassword}
          placeholder="Minimal 6 karakter"
          secureTextEntry
          autoCapitalize="none"
        />

        <FormField
          label="Konfirmasi Kata Sandi"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Ulangi kata sandi"
          secureTextEntry
          autoCapitalize="none"
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <PrimaryButton
          title="Daftar & Masuk"
          loading={loading}
          onPress={handleRegister}
          style={styles.submitBtn}
        />

        <View style={styles.loginRow}>
          <Text style={styles.prompt}>Sudah memiliki akun?</Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.link}>Kembali ke Login</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { maxWidth: FORM_MAX_WIDTH },
  card: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  error: {
    marginTop: 12,
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  submitBtn: { marginTop: 20 },
  loginRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 18,
  },
  prompt: { color: Colors.muted, fontSize: 13 },
  link: { color: Colors.primary, fontSize: 13, fontWeight: "700" },
});
