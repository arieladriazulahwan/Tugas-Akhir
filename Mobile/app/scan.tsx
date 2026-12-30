import { Ionicons } from "@expo/vector-icons";
import {
  CameraView,
  useCameraPermissions,
  type CameraRatio,
} from "expo-camera";
import { File as ExpoFile } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useIsFocused, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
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

type AspectPreference = "AUTO" | "4:3" | "16:9";

type ParsedCameraSize = {
  raw: string;
  longSide: number;
  shortSide: number;
  ratioLabel: CameraRatio | "OTHER";
  aspect: number; // longSide / shortSide (>= 1)
};

function parseAvailableSizes(rawSizes: string[]): ParsedCameraSize[] {
  const parsed: ParsedCameraSize[] = [];
  for (const raw of rawSizes) {
    const m = /^(\d+)x(\d+)$/.exec(raw.trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (!a || !b) continue;
    const longSide = Math.max(a, b);
    const shortSide = Math.min(a, b);
    const aspect = longSide / shortSide;
    let ratioLabel: CameraRatio | "OTHER" = "OTHER";
    if (Math.abs(aspect - 4 / 3) <= 0.08) ratioLabel = "4:3";
    else if (Math.abs(aspect - 16 / 9) <= 0.08) ratioLabel = "16:9";
    else if (Math.abs(aspect - 1) <= 0.05) ratioLabel = "1:1";
    parsed.push({ raw, longSide, shortSide, ratioLabel, aspect });
  }
  return parsed;
}

function selectDeviceCameraConfig(
  rawSizes: string[],
  pref: AspectPreference
): {
  ratio: CameraRatio;
  pictureSize?: string;
  longOverShort: number;
} {
  const parsed = parseAvailableSizes(rawSizes);
  if (parsed.length === 0) {
    const fallbackRatio: CameraRatio = pref === "16:9" ? "16:9" : "4:3";
    return {
      ratio: fallbackRatio,
      pictureSize: undefined,
      longOverShort: fallbackRatio === "16:9" ? 16 / 9 : 4 / 3,
    };
  }

  let targetRatio: CameraRatio = pref === "16:9" ? "16:9" : "4:3";
  if (pref === "AUTO") {
    const has43 = parsed.some((s) => s.ratioLabel === "4:3" && s.longSide >= 1200);
    const has169 = parsed.some((s) => s.ratioLabel === "16:9" && s.longSide >= 1200);
    if (has43) targetRatio = "4:3";
    else if (has169) targetRatio = "16:9";
    else {
      const largest = [...parsed].sort((x, y) => y.longSide * y.shortSide - x.longSide * x.shortSide)[0];
      targetRatio = largest.ratioLabel === "16:9" ? "16:9" : "4:3";
    }
  }

  const ratioCandidates = parsed.filter((s) => s.ratioLabel === targetRatio);
  const pool = ratioCandidates.length > 0 ? ratioCandidates : parsed;

  // Pilih resolusi dokumen ideal (1600-2600px) agar tajam untuk OCR tapi hemat kuota/memori
  const ideal = pool
    .filter((s) => s.longSide >= 1500 && s.longSide <= 2800)
    .sort((x, y) => y.longSide - x.longSide);
  const chosen =
    ideal[0] ??
    [...pool].sort((x, y) => y.longSide - x.longSide)[0];

  return {
    ratio: chosen.ratioLabel === "16:9" ? "16:9" : "4:3",
    pictureSize: chosen.raw,
    longOverShort: chosen.aspect,
  };
}

function cleanupEphemeralCapture(uri?: string | null): void {
  if (!uri || Platform.OS === "web" || !uri.startsWith("file://")) return;
  try {
    const tempFile = new ExpoFile(uri);
    if (tempFile.exists) {
      tempFile.delete();
    }
  } catch {
    // Abaikan kegagalan pembersihan cache non-kritis
  }
}

export default function ScanScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const { scanImageWithOcr } = useAppData();

  const cameraRef = useRef<CameraView>(null);
  const calibratedRef = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();

  const [cameraAvailable, setCameraAvailable] = useState(Platform.OS !== "web");
  const [cameraReady, setCameraReady] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [aspectPref, setAspectPref] = useState<AspectPreference>("AUTO");
  const [deviceSizes, setDeviceSizes] = useState<string[]>([]);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const [processing, setProcessing] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (Platform.OS !== "web") return;
    let active = true;
    CameraView.isAvailableAsync()
      .then((available) => {
        if (active) setCameraAvailable(available);
      })
      .catch(() => {
        if (active) setCameraAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const deviceConfig = useMemo(
    () => selectDeviceCameraConfig(deviceSizes, aspectPref),
    [deviceSizes, aspectPref]
  );

  const isLandscape = winWidth > winHeight;
  const previewAspectRatio = isLandscape
    ? deviceConfig.longOverShort
    : 1 / deviceConfig.longOverShort;

  const fittedFrame = useMemo(() => {
    if (stageSize.width <= 0 || stageSize.height <= 0) return null;
    let w = stageSize.width;
    let h = w / previewAspectRatio;
    if (h > stageSize.height) {
      h = stageSize.height;
      w = h * previewAspectRatio;
    }
    return { width: Math.floor(w), height: Math.floor(h) };
  }, [stageSize.height, stageSize.width, previewAspectRatio]);

  const handleCameraReady = useCallback(async () => {
    setCameraReady(true);
    if (calibratedRef.current || Platform.OS === "web") return;
    calibratedRef.current = true;

    try {
      const sizes = await cameraRef.current?.getAvailablePictureSizesAsync();
      if (sizes && sizes.length > 0) {
        setDeviceSizes(sizes);
      }
    } catch {
      // Tetap gunakan rasio bawaan 4:3 bila perangkat tidak mengekspos daftar ukuran
    }
  }, []);

  const cycleAspectPref = () => {
    setAspectPref((curr) =>
      curr === "AUTO" ? "4:3" : curr === "4:3" ? "16:9" : "AUTO"
    );
  };

  const submitToScanner = async (params: {
    imageUri: string;
    fileName: string;
    mimeType: string;
    webFile?: File | null;
    ephemeralCameraUri?: string | null;
    keepThumbnail?: boolean;
  }) => {
    try {
      const ocrPayload = await scanImageWithOcr({
        imageUri: params.imageUri,
        fileName: params.fileName,
        mimeType: params.mimeType,
        webFile: params.webFile ?? null,
      });

      if (ocrPayload.out_of_scope) {
        const politeMsg =
          ocrPayload.rejection_message ||
          "Dokumen KTP-el berlaku seumur hidup dan berada di luar cakupan pengingat masa berlaku rutin (hanya mendukung SIM, STNK, dan SPPT PBB).";
        setMessage(politeMsg);
        Alert.alert("Dokumen Di Luar Cakupan Pengingat", politeMsg);
        return;
      }

      setPendingScanSession({
        payload: ocrPayload,
        imageUri: params.keepThumbnail ? params.imageUri : undefined,
      });
      setCameraReady(false);
      router.push("/ocr-review");
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : "Gagal membaca dokumen. Pastikan gambar jelas dan coba lagi.";
      setMessage(errMsg);
    } finally {
      cleanupEphemeralCapture(params.ephemeralCameraUri);
    }
  };

  const handleDirectCameraScan = async () => {
    if (processing) return;
    if (!cameraRef.current || !cameraReady) {
      setMessage("Kamera masih bersiap. Tunggu sebentar lalu coba lagi.");
      return;
    }

    setMessage("");
    setProcessing(true);
    setStatusNote("Mengambil bingkai & membaca dokumen...");

    let capturedUri: string | null = null;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        shutterSound: false,
      });

      if (!photo?.uri) {
        setMessage("Gagal menangkap tampilan kamera. Silakan coba lagi.");
        return;
      }

      capturedUri = photo.uri;
      await submitToScanner({
        imageUri: photo.uri,
        fileName: `scan-${Date.now()}.jpg`,
        mimeType: "image/jpeg",
        ephemeralCameraUri: capturedUri,
        keepThumbnail: false,
      });
    } catch (err) {
      cleanupEphemeralCapture(capturedUri);
      setMessage(
        err instanceof Error
          ? err.message
          : "Gagal memindai langsung lewat kamera."
      );
    } finally {
      setTorchEnabled(false);
      setProcessing(false);
      setStatusNote("");
    }
  };

  const pickFromGalleryAndScan = async () => {
    if (processing) return;
    setMessage("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.8,
      });

      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      setProcessing(true);
      setStatusNote("Membaca gambar dokumen dari galeri...");
      await submitToScanner({
        imageUri: asset.uri,
        fileName: asset.fileName ?? `galeri-${Date.now()}.jpg`,
        mimeType: asset.mimeType ?? "image/jpeg",
        webFile: (asset as unknown as { file?: File }).file ?? null,
        keepThumbnail: true,
      });
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Gagal membuka galeri perangkat."
      );
    } finally {
      setProcessing(false);
      setStatusNote("");
    }
  };

  const isLiveCameraActive = Boolean(cameraAvailable && permission?.granted);

  const renderCameraArea = () => {
    if (!cameraAvailable) {
      return (
        <View style={styles.permissionBox}>
          <View style={styles.scanIcon}>
            <Ionicons name="image-outline" size={32} color={Colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>
            Kamera Langsung Tidak Tersedia
          </Text>
          <Text style={styles.permissionText}>
            Perangkat atau browser ini tidak menyediakan kamera langsung. Anda
            tetap dapat memilih gambar dokumen dari galeri di bawah.
          </Text>
        </View>
      );
    }

    if (!permission) {
      return (
        <View style={styles.permissionBox}>
          <ActivityIndicator color={Colors.primary} />
          <Text style={styles.permissionText}>Memeriksa izin kamera...</Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.permissionBox}>
          <View style={styles.scanIcon}>
            <Ionicons name="camera-outline" size={32} color={Colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>Izin Kamera Diperlukan</Text>
          <Text style={styles.permissionText}>
            Aktifkan kamera agar Anda bisa memindai dokumen langsung tanpa
            menyimpan foto ke penyimpanan HP.
          </Text>
          <PrimaryButton
            title="Izinkan Kamera"
            onPress={() => void requestPermission()}
            style={styles.permBtn}
          />
        </View>
      );
    }

    const ratioLabelText =
      aspectPref === "AUTO" ? `Otomatis (${deviceConfig.ratio})` : aspectPref;

    return (
      <View
        style={styles.cameraStage}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setStageSize((prev) =>
            prev.width === width && prev.height === height
              ? prev
              : { width, height }
          );
        }}
      >
        <View
          style={[
            styles.cameraFrameWrap,
            fittedFrame ?? { width: "100%", aspectRatio: previewAspectRatio },
          ]}
        >
          {isFocused ? (
            <CameraView
              ref={cameraRef}
              style={styles.cameraPreview}
              facing="back"
              ratio={deviceConfig.ratio}
              pictureSize={deviceConfig.pictureSize}
              enableTorch={torchEnabled}
              onCameraReady={() => void handleCameraReady()}
              onMountError={() => {
                setCameraReady(false);
                setCameraAvailable(false);
              }}
            />
          ) : (
            <View style={styles.cameraPausedBox}>
              <ActivityIndicator color="#FFFFFF" />
            </View>
          )}

          <View pointerEvents="box-none" style={styles.overlayLayer}>
            <View style={styles.topOverlayRow}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Ubah rasio tampilan kamera"
                onPress={cycleAspectPref}
                style={styles.liveBadge}
              >
                <View style={styles.liveDot} />
                <Text style={styles.liveBadgeText}>{ratioLabelText}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Nyalakan lampu kilat"
                onPress={() => setTorchEnabled((v) => !v)}
                style={[styles.torchBtn, torchEnabled && styles.torchBtnActive]}
              >
                <Ionicons
                  name={torchEnabled ? "flash" : "flash-outline"}
                  size={18}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
            </View>

            <View pointerEvents="none" style={styles.guideRect}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>

            <Text pointerEvents="none" style={styles.overlayHint}>
              Posisikan dokumen di dalam bingkai lalu tekan pindai
            </Text>
          </View>

          {processing ? (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#FFFFFF" />
              <Text style={styles.loadingOverlayText}>
                {statusNote || "Memproses pemindaian..."}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <ScreenContainer
      scroll={!isLiveCameraActive}
      contentStyle={
        isLiveCameraActive ? styles.liveContainer : styles.container
      }
    >
      <AppHeader
        title="Pindai Dokumen"
        subtitle="Arahkan kamera ke SIM, STNK, atau SPPT PBB; dokumen langsung dibaca tanpa menyimpan foto di HP."
      />

      {renderCameraArea()}

      <Text style={styles.storageNote}>
        Hemat penyimpanan: hasil kamera langsung dipindai lalu cache sementara
        otomatis dihapus dari HP.
      </Text>

      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : null}

      <View style={styles.actionsWrap}>
        {isLiveCameraActive ? (
          <PrimaryButton
            title={
              processing
                ? "Sedang Memindai..."
                : cameraReady
                ? "Pindai Dokumen Sekarang"
                : "Menyiapkan Kamera..."
            }
            loading={processing}
            disabled={!cameraReady || processing}
            onPress={() => void handleDirectCameraScan()}
          />
        ) : null}

        <SecondaryButton
          title="Pilih Gambar dari Galeri"
          onPress={() => void pickFromGalleryAndScan()}
        />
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
  liveContainer: {
    flex: 1,
    maxWidth: FORM_MAX_WIDTH,
    paddingBottom: 16,
  },
  cameraStage: {
    flex: 1,
    width: "100%",
    minHeight: 240,
    alignItems: "center",
    justifyContent: "center",
  },
  cameraFrameWrap: {
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#0B1A16",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cameraPreview: {
    flex: 1,
  },
  cameraPausedBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B1A16",
  },
  overlayLayer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "space-between",
    padding: 12,
  },
  topOverlayRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: "rgba(11, 26, 22, 0.72)",
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#22C55E",
  },
  liveBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  torchBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(11, 26, 22, 0.72)",
  },
  torchBtnActive: {
    backgroundColor: Colors.primary,
  },
  guideRect: {
    flex: 1,
    marginVertical: 14,
    marginHorizontal: 10,
    position: "relative",
  },
  corner: {
    position: "absolute",
    width: 24,
    height: 24,
    borderColor: "#A7F3D0",
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  overlayHint: {
    textAlign: "center",
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
    backgroundColor: "rgba(11, 26, 22, 0.68)",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    overflow: "hidden",
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(11, 26, 22, 0.78)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 24,
  },
  loadingOverlayText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  permissionBox: {
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#C8DCD4",
    backgroundColor: Colors.surface,
    alignItems: "center",
    gap: 10,
  },
  scanIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: Colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  permissionTitle: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  permissionText: {
    color: Colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  permBtn: { marginTop: 4, alignSelf: "stretch" },
  storageNote: {
    marginTop: 8,
    color: Colors.muted,
    fontSize: 11,
    lineHeight: 15,
    textAlign: "center",
  },
  message: {
    marginTop: 8,
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  actionsWrap: {
    marginTop: 10,
    gap: 8,
  },
  manualShortcut: {
    marginTop: 8,
    alignItems: "center",
    paddingVertical: 6,
  },
  manualShortcutText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
});
