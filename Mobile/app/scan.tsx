import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { AppHeader } from "@/components/navigation/AppHeader";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import Colors from "@/constants/Colors";
import { FORM_MAX_WIDTH } from "@/constants/Layout";
import { useAppData } from "@/context/AppDataContext";
import { setPendingScanSession } from "@/services/scanSession";
import type { DocumentCategory, ExtractionMode } from "@/types/document";

type ScanCategoryHint = "AUTO" | DocumentCategory;

const HINT_OPTIONS: {
  id: ScanCategoryHint;
  title: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: "AUTO",
    title: "Deteksi Otomatis",
    desc: "Klasifikasi fitur teks OCR (≥70%)",
    icon: "sparkles-outline",
  },
  { id: "KTP", title: "KTP-el", desc: "Identitas WNI", icon: "person-outline" },
  { id: "SIM", title: "SIM", desc: "Izin mengemudi", icon: "car-outline" },
  {
    id: "STNK",
    title: "STNK",
    desc: "Pajak & Plat kendaraan",
    icon: "document-text-outline",
  },
];

const QUICK_SAMPLES: {
  key:
    | "KTP_CLEAN"
    | "KTP_NOISY"
    | "SIM_CLEAN"
    | "SIM_NOISY"
    | "STNK_CLEAN"
    | "STNK_NOISY";
  label: string;
  noisy?: boolean;
}[] = [
  { key: "KTP_CLEAN", label: "KTP Bersih" },
  { key: "KTP_NOISY", label: "KTP Berderau", noisy: true },
  { key: "SIM_CLEAN", label: "SIM Bersih" },
  { key: "SIM_NOISY", label: "SIM Berderau", noisy: true },
  { key: "STNK_CLEAN", label: "STNK Bersih" },
  { key: "STNK_NOISY", label: "STNK Berderau", noisy: true },
];

export default function ScanScreen() {
  const router = useRouter();
  const {
    extractionMode,
    setExtractionMode,
    scanImageWithOcr,
    runSampleOcr,
    isOfflineDemo,
  } = useAppData();

  const [categoryHint, setCategoryHint] = useState<ScanCategoryHint>("AUTO");
  const [selectedAsset, setSelectedAsset] = useState<{
    uri: string;
    fileName?: string;
    mimeType?: string;
    file?: File | null;
  } | null>(null);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState("");

  const pickFromGallery = async () => {
    setMessage("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.9,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setSelectedAsset({
          uri: asset.uri,
          fileName: asset.fileName ?? `galeri-${Date.now()}.jpg`,
          mimeType: asset.mimeType ?? "image/jpeg",
          file: (asset as unknown as { file?: File }).file ?? null,
        });
      }
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Gagal membuka galeri perangkat."
      );
    }
  };

  const captureWithCamera = async () => {
    setMessage("");
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Izin Kamera Diperlukan",
          "Izinkan akses kamera pada pengaturan aplikasi agar Anda dapat memotret dokumen secara langsung."
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.9,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setSelectedAsset({
          uri: asset.uri,
          fileName: asset.fileName ?? `kamera-${Date.now()}.jpg`,
          mimeType: asset.mimeType ?? "image/jpeg",
          file: (asset as unknown as { file?: File }).file ?? null,
        });
      }
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "Kamera tidak tersedia pada perangkat atau browser ini."
      );
    }
  };

  const startScan = async () => {
    if (!selectedAsset) {
      setMessage("Ambil foto kamera atau pilih citra dokumen terlebih dahulu.");
      return;
    }

    setMessage("");
    setProcessing(true);
    try {
      const ocrPayload = await scanImageWithOcr({
        imageUri: selectedAsset.uri,
        fileName: selectedAsset.fileName,
        mimeType: selectedAsset.mimeType,
        webFile: selectedAsset.file,
        documentType: categoryHint,
        extractionMode,
      });

      setPendingScanSession({
        payload: ocrPayload,
        imageUri: selectedAsset.uri,
      });
      router.push("/ocr-review");
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : "Gagal memproses OCR di server. Periksa koneksi ke Backend.";
      setMessage(errMsg);
    } finally {
      setProcessing(false);
    }
  };

  const handleQuickSample = (sampleKey: (typeof QUICK_SAMPLES)[number]["key"]) => {
    const samplePayload = runSampleOcr(sampleKey);
    setPendingScanSession({ payload: samplePayload });
    router.push("/ocr-review");
  };

  return (
    <ScreenContainer contentStyle={styles.container}>
      <AppHeader
        title="Pindai Dokumen (OCR)"
        subtitle="Prapemrosesan Sharp, Tesseract.js, Klasifikasi Otomatis & HIE Levenshtein."
      />

      <Text style={styles.sectionTitle}>1. Mode Ekstraksi Informasi (HIE)</Text>
      <View style={styles.modeRow}>
        {(
          [
            { id: "HYBRID", label: "Hybrid (Levenshtein ≥0.75)" },
            { id: "BASELINE", label: "Baseline (Regex)" },
          ] as { id: ExtractionMode; label: string }[]
        ).map((m) => {
          const active = extractionMode === m.id;
          return (
            <TouchableOpacity
              key={m.id}
              onPress={() => setExtractionMode(m.id)}
              style={[styles.modeChip, active && styles.modeChipActive]}
            >
              <Text
                style={[styles.modeChipText, active && styles.modeChipTextActive]}
              >
                {m.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.sectionTitle}>2. Mode Kategori Dokumen</Text>
      <View style={styles.hintGrid}>
        {HINT_OPTIONS.map((item) => {
          const selected = categoryHint === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => setCategoryHint(item.id)}
              style={[styles.hintCard, selected && styles.hintCardSelected]}
            >
              <Ionicons name={item.icon} size={20} color={Colors.primary} />
              <Text style={styles.hintTitle}>{item.title}</Text>
              <Text style={styles.hintDesc}>{item.desc}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.sectionTitle}>3. Foto / Citra Dokumen</Text>
      <View style={styles.uploadCard}>
        {selectedAsset ? (
          <View style={styles.previewWrap}>
            <Image
              source={{ uri: selectedAsset.uri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
            <Text style={styles.fileLabel} numberOfLines={1}>
              {selectedAsset.fileName || "Citra siap dipindai"}
            </Text>
          </View>
        ) : (
          <View style={styles.emptyUpload}>
            <View style={styles.scanIcon}>
              <Ionicons name="scan-outline" size={32} color={Colors.primary} />
            </View>
            <Text style={styles.uploadTitle}>Bidikan Kamera atau Galeri</Text>
            <Text style={styles.uploadText}>
              Pastikan dokumen tampak penuh, tegak lurus, dan cukup cahaya. Citra
              sementara otomatis dihapus server setelah OCR selesai.
            </Text>
          </View>
        )}

        <View style={styles.pickBtnGroup}>
          <PrimaryButton
            title={selectedAsset ? "Foto Ulang Kamera" : "Buka Kamera"}
            onPress={captureWithCamera}
            style={styles.fullBtn}
          />
          <SecondaryButton
            title={selectedAsset ? "Ganti dari Galeri" : "Pilih dari Galeri"}
            onPress={pickFromGallery}
          />
          {selectedAsset ? (
            <TouchableOpacity
              onPress={() => setSelectedAsset(null)}
              style={styles.clearImageBtn}
            >
              <Text style={styles.clearImageText}>Hapus Pratinjau Gambar</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : null}

      <PrimaryButton
        title={
          processing
            ? "Memproses Sharp -> Tesseract -> HIE..."
            : isOfflineDemo
            ? "Mulai Ekstraksi (Simulasi Offline)"
            : "Kirim ke Backend OCR & Klasifikasi"
        }
        loading={processing}
        onPress={startScan}
        style={styles.startButton}
      />

      <View style={styles.sampleSection}>
        <Text style={styles.sampleHeading}>
          Uji Cepat Sampel Evaluasi (Bersih vs Berderau)
        </Text>
        <Text style={styles.sampleSub}>
          Bandingkan ketahanan mode Hybrid Levenshtein melawan Baseline Regex pada
          teks OCR berderau:
        </Text>
        <View style={styles.sampleGrid}>
          {QUICK_SAMPLES.map((s) => (
            <TouchableOpacity
              key={s.key}
              onPress={() => handleQuickSample(s.key)}
              style={[styles.sampleBtn, s.noisy && styles.sampleBtnNoisy]}
            >
              <Text
                style={[
                  styles.sampleBtnText,
                  s.noisy && styles.sampleBtnTextNoisy,
                ]}
              >
                {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <TouchableOpacity
        onPress={() => router.push("/add-manual")}
        style={styles.manualShortcut}
      >
        <Text style={styles.manualShortcutText}>
          Atau masukkan data dokumen secara manual →
        </Text>
      </TouchableOpacity>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { maxWidth: FORM_MAX_WIDTH },
  sectionTitle: {
    marginTop: 6,
    marginBottom: 10,
    color: Colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  modeRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  modeChip: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: "center",
  },
  modeChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  modeChipText: { color: Colors.muted, fontSize: 12, fontWeight: "700" },
  modeChipTextActive: { color: Colors.primary },
  hintGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  hintCard: {
    width: "48%",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  hintCardSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  hintTitle: {
    marginTop: 6,
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  hintDesc: { marginTop: 2, color: Colors.muted, fontSize: 11 },
  uploadCard: {
    padding: 18,
    borderWidth: 1,
    borderColor: "#C8DCD4",
    borderStyle: "dashed",
    borderRadius: 18,
    backgroundColor: Colors.surface,
  },
  emptyUpload: { alignItems: "center", marginBottom: 16 },
  scanIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: Colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadTitle: {
    marginTop: 12,
    color: Colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  uploadText: {
    marginTop: 6,
    color: Colors.muted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
  },
  previewWrap: { alignItems: "center", marginBottom: 14 },
  previewImage: {
    width: "100%",
    height: 200,
    borderRadius: 12,
    backgroundColor: "#F1F5F4",
  },
  fileLabel: {
    marginTop: 8,
    color: Colors.primaryDark,
    fontSize: 12,
    fontWeight: "600",
  },
  pickBtnGroup: { gap: 9 },
  fullBtn: { width: "100%" },
  clearImageBtn: { alignItems: "center", paddingTop: 4 },
  clearImageText: { color: Colors.danger, fontSize: 12, fontWeight: "700" },
  message: {
    marginTop: 12,
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  startButton: { marginTop: 16 },
  sampleSection: {
    marginTop: 24,
    padding: 15,
    borderRadius: 16,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sampleHeading: { color: Colors.text, fontSize: 13, fontWeight: "800" },
  sampleSub: {
    marginTop: 4,
    marginBottom: 12,
    color: Colors.muted,
    fontSize: 11,
    lineHeight: 16,
  },
  sampleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  sampleBtn: {
    width: "48%",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    alignItems: "center",
  },
  sampleBtnNoisy: {
    borderColor: Colors.warning,
    backgroundColor: "#FFF9EE",
  },
  sampleBtnText: { color: Colors.text, fontSize: 12, fontWeight: "700" },
  sampleBtnTextNoisy: { color: "#92400E" },
  manualShortcut: {
    marginTop: 18,
    alignItems: "center",
    paddingVertical: 8,
  },
  manualShortcutText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
});
