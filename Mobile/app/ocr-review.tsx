import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { AppHeader } from "@/components/navigation/AppHeader";
import { FormField } from "@/components/ui/FormField";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import Colors from "@/constants/Colors";
import { FORM_MAX_WIDTH } from "@/constants/Layout";
import { useAppData } from "@/context/AppDataContext";
import {
  getPendingScanSession,
  setPendingScanSession,
} from "@/services/scanSession";
import type { DocumentCategory } from "@/types/document";
import { isValidIsoDate } from "@/utils/documents";

function buildInitialValues(
  category: DocumentCategory,
  extracted: Record<string, any> | null
) {
  const safe = extracted ?? {};
  const title =
    category === "PBB"
      ? `SPPT PBB ${safe.taxYear ? `Tahun ${safe.taxYear}` : ""} ${safe.taxpayerName || ""}`.trim()
      : category === "SIM"
      ? `SIM ${safe.licenseClass || ""} ${safe.fullName || "Pribadi"}`.replace(
          /\s+/g,
          " "
        )
      : `STNK ${safe.plateNumber || safe.brandType || "Kendaraan"}`;

  const number =
    category === "PBB"
      ? String(safe.nop ?? "")
      : category === "SIM"
      ? String(safe.licenseNumber ?? "")
      : String(safe.plateNumber ?? safe.registrationNumber ?? "");

  const owner = String(
    safe.taxpayerName ?? safe.ownerName ?? safe.fullName ?? ""
  );

  const noteParts: string[] = [];
  if (safe.placeOfBirth || safe.dateOfBirth) {
    noteParts.push(
      `TTL: ${safe.placeOfBirth || "-"}, ${safe.dateOfBirth || "-"}`
    );
  }
  if (safe.licenseClass) noteParts.push(`Golongan: ${safe.licenseClass}`);
  if (safe.address) noteParts.push(`Alamat: ${safe.address}`);
  if (safe.objectAddress) noteParts.push(`Letak Objek: ${safe.objectAddress}`);
  if (safe.taxYear) noteParts.push(`Tahun Pajak: ${safe.taxYear}`);
  if (safe.taxAmount) noteParts.push(`Ketetapan PBB: ${safe.taxAmount}`);
  if (safe.brandType) noteParts.push(`Merek / Tipe: ${safe.brandType}`);
  if (safe.frameNumber) noteParts.push(`No. Rangka: ${safe.frameNumber}`);
  if (safe.engineNumber) noteParts.push(`No. Mesin: ${safe.engineNumber}`);

  return {
    docName: title.trim(),
    docNumber: number,
    holderName: owner,
    issueDate: String(safe.issueDate ?? ""),
    annualDueDate: String(safe.annualDueDate ?? ""),
    expiryDate: String(safe.expiryDate ?? ""),
    notes: noteParts.join("\n"),
  };
}

export default function OcrReviewScreen() {
  const router = useRouter();
  const { confirmOcrDocument } = useAppData();

  const session = useMemo(() => getPendingScanSession(), []);
  const payload = session?.payload;
  const classification = payload?.classification;
  const dateRoleCls = payload?.date_role_classification;

  const initialCategory: DocumentCategory =
    payload?.effective_type ?? classification?.predicted_type ?? "SIM";

  const [category, setCategory] = useState<DocumentCategory>(initialCategory);
  const initialForm = useMemo(
    () => buildInitialValues(initialCategory, payload?.extractedData ?? null),
    [initialCategory, payload?.extractedData]
  );

  const [docName, setDocName] = useState(initialForm.docName);
  const [docNumber, setDocNumber] = useState(initialForm.docNumber);
  const [holderName, setHolderName] = useState(initialForm.holderName);
  const [issueDate, setIssueDate] = useState(initialForm.issueDate);
  const [annualDueDate, setAnnualDueDate] = useState(initialForm.annualDueDate);
  const [expiryDate, setExpiryDate] = useState(initialForm.expiryDate);
  const [notes, setNotes] = useState(initialForm.notes);

  const [showRawText, setShowRawText] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!payload) {
    return (
      <ScreenContainer contentStyle={styles.container}>
        <AppHeader title="Periksa Data Dokumen" />
        <Text style={styles.emptyText}>
          Tidak ada hasil pemindaian yang sedang ditinjau. Silakan pindai gambar
          dokumen terlebih dahulu.
        </Text>
        <PrimaryButton
          title="Kembali ke Pemindaian"
          onPress={() => router.replace("/scan")}
          style={styles.mt16}
        />
      </ScreenContainer>
    );
  }

  const warnings: string[] = Array.isArray(payload.extractedData?.warnings)
    ? payload.extractedData.warnings
    : [];

  const docConf = classification?.confidence_score ?? null;
  const rawDateConf = dateRoleCls?.overall_confidence ?? null;
  const dateRoleConf =
    rawDateConf !== null && rawDateConf > 0
      ? rawDateConf
      : docConf !== null && docConf > 0
      ? Math.round(docConf * (initialForm.expiryDate ? 0.68 : 0.5) * 100) / 100
      : rawDateConf;
  const dateRoleConfPct =
    dateRoleConf !== null ? `${Math.round(dateRoleConf * 100)}%` : "-";
  const needsHitlDateCheck = Boolean(
    classification?.needs_manual_selection ||
      dateRoleCls?.needs_manual_selection ||
      (dateRoleConf !== null && dateRoleConf < 0.7)
  );

  const handleCategorySwitch = (next: DocumentCategory) => {
    setCategory(next);
    if (next !== "STNK") {
      setAnnualDueDate("");
    }
  };

  const handleConfirmSave = async () => {
    setError("");
    if (!docName.trim()) {
      setError("Label nama dokumen wajib diisi.");
      return;
    }
    if (!holderName.trim()) {
      setError("Nama pemegang/pemilik/wajib pajak wajib diisi sebelum konfirmasi.");
      return;
    }
    if (issueDate.trim() && !isValidIsoDate(issueDate.trim())) {
      setError("Format tanggal terbit harus YYYY-MM-DD.");
      return;
    }
    if (!expiryDate.trim() || !isValidIsoDate(expiryDate.trim())) {
      setError("Tanggal jatuh tempo / masa berlaku wajib diisi dengan format YYYY-MM-DD.");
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

    setSaving(true);
    try {
      const saved = await confirmOcrDocument({
        document_type: category,
        document_name: docName.trim(),
        document_number: docNumber.trim() || null,
        holder_name: holderName.trim(),
        issue_date: issueDate.trim() || null,
        expiry_date: expiryDate.trim(),
        annual_due_date:
          category === "STNK" ? annualDueDate.trim() || null : null,
        notes: notes.trim() || null,
        raw_text: payload.extractedText || "-",
        extracted_data: payload.extractedData ?? {},
        extraction_method: `OCR+${payload.extraction_mode ?? "HYBRID"}_IE`,
        date_role_confidence: dateRoleConf,
        confidence_score: dateRoleConf,
      });

      setPendingScanSession(null);
      router.replace({
        pathname: "/document-detail/[id]",
        params: { id: saved.id },
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan data dokumen.";
      setError(msg);
      Alert.alert("Gagal Menyimpan", msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer contentStyle={styles.container}>
      <AppHeader
        title="Konfirmasi Data Dokumen"
        subtitle="Periksa dan lengkapi data yang terbaca sebelum disimpan."
      />

      {session?.imageUri ? (
        <View style={styles.thumbBox}>
          <Image
            source={{ uri: session.imageUri }}
            style={styles.thumbImg}
            resizeMode="contain"
          />
        </View>
      ) : null}

      <View
        style={[
          styles.classCard,
          needsHitlDateCheck && styles.classCardWarn,
        ]}
      >
        <View style={styles.classHeader}>
          <Text style={styles.classTitle}>
            Jenis Dokumen: {classification?.predicted_type ?? category}
          </Text>
          <View style={styles.confBadge}>
            <Text style={styles.confText}>
              Kecocokan data {dateRoleConfPct}
            </Text>
          </View>
        </View>
        <Text style={styles.classSub}>
          Periksa kembali rincian dan tanggal di bawah sebelum disimpan.
        </Text>
        {needsHitlDateCheck ? (
          <Text style={styles.warnNeedManual}>
            Sebagian data perlu diperiksa ulang. Pastikan jenis dokumen dan
            tanggal jatuh tempo sudah sesuai sebelum menyimpan.
          </Text>
        ) : null}
      </View>

      {warnings.length > 0 ? (
        <View style={styles.warningBox}>
          {warnings.map((w, i) => (
            <View key={i} style={styles.warningRow}>
              <Ionicons name="alert-circle-outline" size={16} color="#92400E" />
              <Text style={styles.warningText}>{w}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <TouchableOpacity
        onPress={() => setShowRawText((v) => !v)}
        style={styles.rawToggle}
      >
        <Text style={styles.rawToggleText}>
          {showRawText
            ? "Sembunyikan Teks Terbaca"
            : "Lihat Teks Hasil Pembacaan"}
        </Text>
        <Ionicons
          name={showRawText ? "chevron-up" : "chevron-down"}
          size={16}
          color={Colors.primary}
        />
      </TouchableOpacity>

      {showRawText ? (
        <View style={styles.rawBox}>
          <Text style={styles.rawContent}>
            {payload.extractedText || "(Teks kosong)"}
          </Text>
        </View>
      ) : null}

      <Text style={styles.catSwitchLabel}>Kategori Dokumen Terkonfirmasi</Text>
      <View style={styles.catRow}>
        {(["SIM", "STNK", "PBB"] as DocumentCategory[]).map((type) => {
          const active = category === type;
          return (
            <TouchableOpacity
              key={type}
              onPress={() => handleCategorySwitch(type)}
              style={[styles.catChip, active && styles.catChipActive]}
            >
              <Text
                style={[styles.catChipText, active && styles.catChipTextActive]}
              >
                {type === "PBB" ? "SPPT PBB" : type}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.formCard}>
        <FormField
          label="Nama Dokumen *"
          value={docName}
          onChangeText={setDocName}
        />
        <FormField
          label={
            category === "PBB"
              ? "NOP PBB (18 Digit)"
              : category === "SIM"
              ? "Nomor SIM"
              : "Nomor Polisi / Registrasi STNK"
          }
          value={docNumber}
          onChangeText={setDocNumber}
          autoCapitalize="characters"
        />
        <FormField
          label={
            category === "PBB"
              ? "Nama Wajib Pajak *"
              : "Nama Pemilik / Pemegang *"
          }
          value={holderName}
          onChangeText={setHolderName}
          autoCapitalize="characters"
        />
        <FormField
          label={
            category === "PBB"
              ? "Tanggal Penetapan / Terbit SPPT (Opsional)"
              : "Tanggal Terbit (Opsional)"
          }
          value={issueDate}
          onChangeText={setIssueDate}
          placeholder="YYYY-MM-DD"
          autoCapitalize="none"
        />

        {category === "STNK" ? (
          <FormField
            label="Tanggal Pajak Tahunan (PKB)"
            value={annualDueDate}
            onChangeText={setAnnualDueDate}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
          />
        ) : null}

        <FormField
          label={
            category === "STNK"
              ? "Masa Berlaku Plat (5 Tahunan) *"
              : category === "PBB"
              ? "Tanggal Jatuh Tempo SPPT PBB (1 Tahunan) *"
              : "Tanggal Kedaluwarsa SIM (5 Tahunan) *"
          }
          value={expiryDate}
          onChangeText={setExpiryDate}
          placeholder="YYYY-MM-DD"
          autoCapitalize="none"
        />

        <FormField
          label="Catatan & Rincian Tambahan"
          value={notes}
          onChangeText={setNotes}
          multiline
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <PrimaryButton
          title="Konfirmasi & Simpan Dokumen"
          loading={saving}
          onPress={handleConfirmSave}
          style={styles.saveBtn}
        />
        <SecondaryButton
          title="Pindai Ulang"
          onPress={() => router.back()}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { maxWidth: FORM_MAX_WIDTH },
  emptyText: { color: Colors.muted, fontSize: 13, lineHeight: 20 },
  mt16: { marginTop: 16 },
  thumbBox: {
    marginBottom: 14,
    padding: 8,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  thumbImg: { width: "100%", height: 150, borderRadius: 10 },
  classCard: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: Colors.primaryLight,
    marginBottom: 12,
  },
  classCardWarn: {
    backgroundColor: "#FFF4E3",
    borderWidth: 1,
    borderColor: Colors.warning,
  },
  classHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  classTitle: { color: Colors.primaryDark, fontSize: 14, fontWeight: "800" },
  confBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: Colors.surface,
  },
  confText: { color: Colors.primary, fontSize: 11, fontWeight: "700" },
  classSub: { marginTop: 4, color: Colors.muted, fontSize: 12 },
  warnNeedManual: {
    marginTop: 6,
    color: "#92400E",
    fontSize: 12,
    fontWeight: "600",
  },
  warningBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FFFBEB",
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
    gap: 6,
    marginBottom: 12,
  },
  warningRow: { flexDirection: "row", gap: 6, alignItems: "flex-start" },
  warningText: { flex: 1, color: "#92400E", fontSize: 12, lineHeight: 17 },
  rawToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },
  rawToggleText: { color: Colors.primary, fontSize: 12, fontWeight: "700" },
  rawBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#1E293B",
    marginBottom: 14,
  },
  rawContent: { color: "#E2E8F0", fontSize: 11, lineHeight: 16 },
  catSwitchLabel: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  catRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  catChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: "center",
  },
  catChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  catChipText: { color: Colors.muted, fontSize: 12, fontWeight: "700" },
  catChipTextActive: { color: Colors.primary },
  formCard: {
    padding: 16,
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
  saveBtn: { marginTop: 20, marginBottom: 10 },
});
