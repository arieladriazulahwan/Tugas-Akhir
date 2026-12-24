import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { AppHeader } from "@/components/navigation/AppHeader";
import { FormField } from "@/components/ui/FormField";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import Colors from "@/constants/Colors";
import { FORM_MAX_WIDTH } from "@/constants/Layout";
import { useAppData } from "@/context/AppDataContext";
import type { DocumentCategory } from "@/types/document";
import { isValidIsoDate } from "@/utils/documents";

const CATEGORIES: {
  id: DocumentCategory;
  title: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: "SIM", title: "SIM", desc: "Masa berlaku 5 tahun", icon: "car-outline" },
  {
    id: "STNK",
    title: "STNK",
    desc: "PKB 1 thn & Plat 5 thn",
    icon: "document-text-outline",
  },
  { id: "PBB", title: "SPPT PBB", desc: "Jatuh tempo 1 tahunan", icon: "home-outline" },
];

export default function AddManualScreen() {
  const router = useRouter();
  const { createManualDocument } = useAppData();

  const [category, setCategory] = useState<DocumentCategory>("SIM");
  const [docName, setDocName] = useState("SIM C Motor Pribadi");
  const [docNumber, setDocNumber] = useState("");
  const [holderName, setHolderName] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [annualDueDate, setAnnualDueDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSelectCategory = (next: DocumentCategory) => {
    setCategory(next);
    setError("");
    if (
      !docName ||
      docName === "SIM C Motor Pribadi" ||
      docName === "STNK Kendaraan Pribadi" ||
      docName === "SPPT PBB Rumah Pribadi"
    ) {
      setDocName(
        next === "PBB"
          ? "SPPT PBB Rumah Pribadi"
          : next === "SIM"
          ? "SIM C Motor Pribadi"
          : "STNK Kendaraan Pribadi"
      );
    }
    if (next !== "STNK") {
      setAnnualDueDate("");
    }
  };

  const handleSave = async () => {
    setError("");
    if (!docName.trim()) {
      setError("Nama tampilan dokumen wajib diisi.");
      return;
    }
    if (issueDate.trim() && !isValidIsoDate(issueDate.trim())) {
      setError("Format tanggal terbit harus YYYY-MM-DD (contoh: 2023-06-16).");
      return;
    }
    if (!expiryDate.trim() || !isValidIsoDate(expiryDate.trim())) {
      setError(
        category === "STNK"
          ? "Tanggal masa berlaku Plat 5 Tahunan wajib diisi (format YYYY-MM-DD)."
          : category === "PBB"
          ? "Tanggal jatuh tempo SPPT PBB wajib diisi (format YYYY-MM-DD)."
          : "Tanggal kedaluwarsa SIM wajib diisi (format YYYY-MM-DD)."
      );
      return;
    }
    if (
      category === "STNK" &&
      annualDueDate.trim() &&
      !isValidIsoDate(annualDueDate.trim())
    ) {
      setError("Format tanggal pajak tahunan PKB harus YYYY-MM-DD.");
      return;
    }
    if (
      issueDate.trim() &&
      expiryDate.trim() &&
      issueDate.trim() > expiryDate.trim()
    ) {
      setError("Tanggal terbit tidak boleh setelah tanggal jatuh tempo / kedaluwarsa.");
      return;
    }

    setSaving(true);
    try {
      const created = await createManualDocument({
        document_type: category,
        document_name: docName.trim(),
        document_number: docNumber.trim() || null,
        holder_name: holderName.trim() || null,
        issue_date: issueDate.trim() || null,
        expiry_date: expiryDate.trim(),
        annual_due_date:
          category === "STNK" ? annualDueDate.trim() || null : null,
        notes: notes.trim() || null,
      });

      router.replace({
        pathname: "/document-detail/[id]",
        params: { id: created.id },
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan dokumen.";
      setError(msg);
      Alert.alert("Gagal Menyimpan", msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer contentStyle={styles.container}>
      <AppHeader
        title="Input Manual Dokumen"
        subtitle="Catat SIM, STNK, atau SPPT PBB-P2 tanpa pemindaian kamera."
      />

      <Text style={styles.sectionTitle}>1. Pilih Jenis Dokumen Resmi</Text>
      <View style={styles.categoryRow}>
        {CATEGORIES.map((item) => {
          const active = category === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => handleSelectCategory(item.id)}
              style={[styles.catCard, active && styles.catCardActive]}
            >
              <Ionicons name={item.icon} size={22} color={Colors.primary} />
              <Text style={styles.catTitle}>{item.title}</Text>
              <Text style={styles.catDesc}>{item.desc}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.formCard}>
        <FormField
          label="Label Nama Dokumen *"
          value={docName}
          onChangeText={setDocName}
          placeholder="Contoh: SIM C Motor Pribadi"
        />

        <FormField
          label={
            category === "PBB"
              ? "NOP PBB (18 Digit)"
              : category === "SIM"
              ? "Nomor SIM (14 Digit)"
              : "Nomor Polisi / Registrasi STNK"
          }
          value={docNumber}
          onChangeText={setDocNumber}
          placeholder={
            category === "PBB"
              ? "72.71.010.001.001-0123.0"
              : category === "SIM"
              ? "3242-7707-000031"
              : "DN 4589 XY"
          }
          autoCapitalize="characters"
        />

        <FormField
          label={
            category === "PBB"
              ? "Nama Wajib Pajak"
              : "Nama Pemegang / Pemilik"
          }
          value={holderName}
          onChangeText={setHolderName}
          placeholder="Nama sesuai dokumen"
          autoCapitalize="characters"
        />

        <FormField
          label={
            category === "PBB"
              ? "Tanggal Penetapan SPPT (Opsional)"
              : "Tanggal Terbit (Opsional)"
          }
          value={issueDate}
          onChangeText={setIssueDate}
          placeholder="YYYY-MM-DD (misal 2026-02-10)"
          autoCapitalize="none"
        />

        {category === "STNK" ? (
          <FormField
            label="Tanggal Pajak Tahunan (PKB 1 Thn)"
            value={annualDueDate}
            onChangeText={setAnnualDueDate}
            placeholder="YYYY-MM-DD (misal 2027-08-20)"
            autoCapitalize="none"
          />
        ) : null}

        <FormField
          label={
            category === "STNK"
              ? "Tanggal Masa Berlaku Plat (5 Tahunan) *"
              : category === "PBB"
              ? "Tanggal Jatuh Tempo SPPT PBB (1 Thn) *"
              : "Tanggal Kedaluwarsa SIM (5 Thn) *"
          }
          value={expiryDate}
          onChangeText={setExpiryDate}
          placeholder="YYYY-MM-DD (misal 2026-09-30)"
          autoCapitalize="none"
        />

        <FormField
          label="Catatan Tambahan"
          value={notes}
          onChangeText={setNotes}
          placeholder="Contoh: Lokasi Samsat/Satpas, letak objek pajak PBB, atau ketetapan rupiah"
          multiline
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <PrimaryButton
          title="Simpan Dokumen & Aktifkan Pengingat"
          loading={saving}
          onPress={handleSave}
          style={styles.saveBtn}
        />
        <SecondaryButton title="Batal" onPress={() => router.back()} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { maxWidth: FORM_MAX_WIDTH },
  sectionTitle: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 10,
  },
  categoryRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  catCard: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: "center",
  },
  catCardActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  catTitle: {
    marginTop: 6,
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  catDesc: {
    marginTop: 2,
    color: Colors.muted,
    fontSize: 10,
    textAlign: "center",
  },
  formCard: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  error: {
    marginTop: 12,
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  saveBtn: { marginTop: 20, marginBottom: 10 },
});
