import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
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
import { StatusBadge } from "@/components/ui/StatusBadge";
import Colors from "@/constants/Colors";
import { useAppData } from "@/context/AppDataContext";
import type { DocumentRecord } from "@/types/document";
import { formatDate, getDocumentStatus, isValidIsoDate } from "@/utils/documents";

export default function DocumentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    documents,
    reminders: allReminders,
    fetchDocumentDetail,
    updateDocument,
    deleteDocument,
  } = useAppData();

  const cachedDoc = documents.find((item) => item.id === id) ?? null;
  const [detailDoc, setDetailDoc] = useState<DocumentRecord | null>(cachedDoc);
  const [loadingDetail, setLoadingDetail] = useState(Boolean(id) && !cachedDoc);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const [docName, setDocName] = useState(cachedDoc?.title ?? "");
  const [docNumber, setDocNumber] = useState(cachedDoc?.number ?? "");
  const [holderName, setHolderName] = useState(cachedDoc?.owner ?? "");
  const [issueDate, setIssueDate] = useState(cachedDoc?.issuedAt ?? "");
  const [annualDueDate, setAnnualDueDate] = useState(
    cachedDoc?.annualTaxDue ?? ""
  );
  const [expiryDate, setExpiryDate] = useState(
    cachedDoc?.category === "STNK"
      ? cachedDoc?.fiveYearDue ?? ""
      : cachedDoc?.expiresAt ?? ""
  );
  const [notes, setNotes] = useState(cachedDoc?.notes ?? "");

  useEffect(() => {
    if (!id) return;
    let mounted = true;
    fetchDocumentDetail(id)
      .then((fresh) => {
        if (!mounted) return;
        if (fresh) {
          setDetailDoc(fresh);
          setDocName(fresh.title);
          setDocNumber(fresh.number);
          setHolderName(fresh.owner);
          setIssueDate(fresh.issuedAt ?? "");
          setAnnualDueDate(fresh.annualTaxDue ?? "");
          setExpiryDate(
            fresh.category === "STNK"
              ? fresh.fiveYearDue ?? ""
              : fresh.expiresAt ?? ""
          );
          setNotes(fresh.notes ?? "");
        }
      })
      .finally(() => {
        if (mounted) setLoadingDetail(false);
      });
    return () => {
      mounted = false;
    };
  }, [fetchDocumentDetail, id]);

  const doc = detailDoc ?? cachedDoc;

  if (loadingDetail && !doc) {
    return (
      <ScreenContainer>
        <AppHeader title="Detail Dokumen" />
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.body}>Memuat detail dokumen...</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (!doc) {
    return (
      <ScreenContainer>
        <AppHeader title="Dokumen Tidak Ditemukan" />
        <Text style={styles.body}>
          Dokumen ini mungkin sudah dihapus atau Anda tidak memiliki akses.
        </Text>
        <PrimaryButton
          title="Kembali ke Dokumen"
          onPress={() => router.navigate("/(tabs)/documents")}
          style={styles.save}
        />
      </ScreenContainer>
    );
  }

  const handleSaveUpdate = async () => {
    setEditError("");
    if (!docName.trim()) {
      setEditError("Nama dokumen wajib diisi.");
      return;
    }
    if (issueDate.trim() && !isValidIsoDate(issueDate.trim())) {
      setEditError("Format tanggal terbit harus YYYY-MM-DD.");
      return;
    }
    if (doc.category !== "KTP") {
      if (!expiryDate.trim() || !isValidIsoDate(expiryDate.trim())) {
        setEditError("Tanggal masa berlaku wajib diisi (format YYYY-MM-DD).");
        return;
      }
    }
    if (
      doc.category === "STNK" &&
      annualDueDate.trim() &&
      !isValidIsoDate(annualDueDate.trim())
    ) {
      setEditError("Format tanggal pajak tahunan PKB harus YYYY-MM-DD.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateDocument(doc.id, {
        document_type: doc.category,
        document_name: docName.trim(),
        document_number: docNumber.trim() || null,
        holder_name: holderName.trim() || null,
        issue_date: issueDate.trim() || null,
        expiry_date: doc.category === "KTP" ? null : expiryDate.trim(),
        annual_due_date:
          doc.category === "STNK" ? annualDueDate.trim() || null : null,
        notes: notes.trim() || null,
      });

      const refreshed = await fetchDocumentDetail(doc.id);
      setDetailDoc(refreshed ?? updated);
      setEditing(false);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : "Gagal memperbarui dokumen."
      );
    } finally {
      setSaving(false);
    }
  };

  const executeDelete = async () => {
    try {
      await deleteDocument(doc.id);
      router.replace("/(tabs)/documents");
    } catch (err) {
      Alert.alert(
        "Gagal Menghapus",
        err instanceof Error ? err.message : "Terjadi kesalahan saat menghapus."
      );
    }
  };

  const handleDelete = () => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm(`Hapus dokumen "${doc.title}" beserta pengingatnya?`)) {
        void executeDelete();
      }
      return;
    }

    Alert.alert(
      "Hapus Dokumen",
      `Dokumen "${doc.title}", riwayat versi, dan jadwal pengingatnya akan dihapus permanen.`,
      [
        { text: "Batal", style: "cancel" },
        { text: "Hapus", style: "destructive", onPress: () => void executeDelete() },
      ]
    );
  };

  const status = getDocumentStatus(doc);
  const versions = doc.versions ?? [];
  const docReminders =
    doc.reminders ?? allReminders.filter((r) => r.documentId === doc.id);

  return (
    <ScreenContainer>
      <AppHeader title={doc.title} subtitle={doc.owner || "Pemegang belum diisi"} />

      <View style={styles.summary}>
        <View style={styles.categoryIcon}>
          <Ionicons
            name={
              doc.category === "KTP"
                ? "person-outline"
                : doc.category === "SIM"
                ? "car-outline"
                : "document-text-outline"
            }
            size={25}
            color={Colors.primary}
          />
        </View>
        <View style={styles.summaryCopy}>
          <Text style={styles.category}>
            {doc.category === "KTP" ? "KTP Elektronik (KTP-el)" : doc.category}
          </Text>
          <Text style={styles.number}>
            {doc.number || "Nomor dokumen belum diisi"}
          </Text>
        </View>
        <StatusBadge status={status} />
      </View>

      <Text style={styles.section}>Informasi Dokumen</Text>

      {editing ? (
        <View style={styles.editCard}>
          <FormField
            label="Nama Dokumen *"
            value={docName}
            onChangeText={setDocName}
          />
          <FormField
            label="Nomor Resmi Dokumen"
            value={docNumber}
            onChangeText={setDocNumber}
            autoCapitalize="characters"
          />
          <FormField
            label="Nama Pemilik / Pemegang"
            value={holderName}
            onChangeText={setHolderName}
            autoCapitalize="characters"
          />
          <FormField
            label="Tanggal Terbit"
            value={issueDate}
            onChangeText={setIssueDate}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
          />

          {doc.category === "STNK" ? (
            <FormField
              label="Tanggal Pajak Tahunan (PKB)"
              value={annualDueDate}
              onChangeText={setAnnualDueDate}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
            />
          ) : null}

          {doc.category !== "KTP" ? (
            <FormField
              label={
                doc.category === "STNK"
                  ? "Masa Berlaku Plat (5 Tahunan) *"
                  : "Tanggal Kedaluwarsa SIM *"
              }
              value={expiryDate}
              onChangeText={setExpiryDate}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
            />
          ) : null}

          <FormField
            label="Catatan"
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          {editError ? <Text style={styles.error}>{editError}</Text> : null}

          <PrimaryButton
            title="Simpan Perubahan & Sinkronkan Pengingat"
            loading={saving}
            onPress={handleSaveUpdate}
            style={styles.save}
          />
          <SecondaryButton
            title="Batalkan"
            onPress={() => {
              setEditing(false);
              setEditError("");
            }}
          />
        </View>
      ) : (
        <View style={styles.infoCard}>
          <InfoRow label="Jenis Dokumen" value={doc.category} />
          <InfoRow label="Nomor Dokumen" value={doc.number || "-"} />
          <InfoRow label="Nama Pemegang" value={doc.owner || "-"} />
          <InfoRow
            label="Tanggal Terbit"
            value={doc.issuedAt ? formatDate(doc.issuedAt) : "-"}
          />
          {doc.category === "KTP" ? (
            <InfoRow
              label="Masa Berlaku"
              value="Seumur Hidup (UU No. 24 Tahun 2013)"
            />
          ) : doc.category === "STNK" ? (
            <>
              <InfoRow
                label="Pajak Tahunan (PKB)"
                value={formatDate(doc.annualTaxDue)}
              />
              <InfoRow
                label="Masa Berlaku Plat (5 Thn)"
                value={formatDate(doc.fiveYearDue)}
              />
            </>
          ) : (
            <InfoRow
              label="Tanggal Kedaluwarsa"
              value={formatDate(doc.expiresAt)}
            />
          )}
          <InfoRow label="Catatan / Ekstraksi" value={doc.notes || "-"} />
        </View>
      )}

      {doc.category === "STNK" ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>
            Siklus Ganda STNK: Pajak tahunan (PKB) dipantau terpisah dari masa
            berlaku ganti plat TNKB 5 tahunan.
          </Text>
        </View>
      ) : null}

      <Text style={styles.section}>
        Jadwal Event Reminder ({doc.category === "KTP" ? 0 : docReminders.length})
      </Text>
      {doc.category === "KTP" ? (
        <View style={styles.reminderEmpty}>
          <Ionicons
            name="shield-checkmark-outline"
            size={20}
            color={Colors.primary}
          />
          <Text style={styles.reminderText}>
            KTP-el berlaku seumur hidup sehingga sistem tidak membuat jadwal
            pengingat kedaluwarsa.
          </Text>
        </View>
      ) : docReminders.length === 0 ? (
        <View style={styles.reminderEmpty}>
          <Ionicons
            name="notifications-off-outline"
            size={20}
            color={Colors.muted}
          />
          <Text style={styles.reminderText}>
            Belum ada jadwal pengingat tersimpan untuk dokumen ini.
          </Text>
        </View>
      ) : (
        <View style={styles.boxList}>
          {docReminders.slice(0, 10).map((r) => (
            <View key={r.id} style={styles.subItemRow}>
              <View style={styles.subItemLeft}>
                <Text style={styles.subItemTitle}>{r.kind}</Text>
                <Text style={styles.subItemDate}>
                  Jadwal: {formatDate(r.reminderDate)}
                </Text>
              </View>
              <View
                style={[
                  styles.smallBadge,
                  r.status === "SENT" ? styles.badgeSent : styles.badgePending,
                ]}
              >
                <Text
                  style={[
                    styles.smallBadgeText,
                    r.status === "SENT"
                      ? styles.badgeSentText
                      : styles.badgePendingText,
                  ]}
                >
                  {r.status}
                </Text>
              </View>
            </View>
          ))}
          {docReminders.length > 10 ? (
            <Text style={styles.moreText}>
              +{docReminders.length - 10} jadwal berikutnya tersedia di tab
              Pengingat.
            </Text>
          ) : null}
        </View>
      )}

      <Text style={styles.section}>
        Riwayat Pembaruan / Audit Trail ({versions.length})
      </Text>
      {versions.length === 0 ? (
        <View style={styles.reminderEmpty}>
          <Ionicons name="time-outline" size={20} color={Colors.muted} />
          <Text style={styles.reminderText}>
            Belum ada riwayat perubahan nomor atau perpanjangan masa berlaku.
          </Text>
        </View>
      ) : (
        <View style={styles.boxList}>
          {versions.map((v) => (
            <View key={v.id} style={styles.versionCard}>
              <Text style={styles.versionNotes}>
                {v.change_notes || "Pembaruan informasi dokumen."}
              </Text>
              <Text style={styles.versionMeta}>
                Nomor: {v.previous_document_number || "-"} →{" "}
                {v.new_document_number || "-"}
              </Text>
              <Text style={styles.versionMeta}>
                Kedaluwarsa: {v.previous_expiry_date || "-"} →{" "}
                {v.new_expiry_date || "-"}
              </Text>
            </View>
          ))}
        </View>
      )}

      {!editing ? (
        <View style={styles.actionsWrap}>
          <PrimaryButton
            title="Perbarui / Perpanjang Dokumen"
            onPress={() => setEditing(true)}
          />
          <SecondaryButton
            title="Buka Panduan Perpanjangan Resmi"
            onPress={() =>
              router.push({
                pathname: "/guide",
                params: { category: doc.category },
              })
            }
          />
          <TouchableOpacity onPress={handleDelete} style={styles.deleteBtn}>
            <Ionicons name="trash-outline" size={18} color={Colors.danger} />
            <Text style={styles.deleteBtnText}>Hapus Dokumen Ini</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </ScreenContainer>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value || "Belum diisi"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centerLoading: { alignItems: "center", paddingVertical: 40, gap: 12 },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    padding: 15,
    borderRadius: 16,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  categoryIcon: {
    width: 48,
    height: 48,
    marginRight: 12,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primaryLight,
  },
  summaryCopy: { flex: 1 },
  category: { color: Colors.text, fontSize: 13, fontWeight: "700" },
  number: { marginTop: 4, color: Colors.muted, fontSize: 12 },
  section: {
    marginTop: 22,
    marginBottom: 10,
    color: Colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  infoCard: {
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  editCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  infoRow: {
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  label: { color: Colors.muted, fontSize: 11 },
  value: {
    marginTop: 4,
    color: Colors.text,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "600",
  },
  body: { color: Colors.muted, fontSize: 13, lineHeight: 20 },
  note: {
    padding: 12,
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: Colors.infoBackground,
  },
  noteText: { color: Colors.infoText, fontSize: 12, lineHeight: 18 },
  reminderEmpty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 13,
    backgroundColor: Colors.primaryLight,
  },
  reminderText: { flex: 1, color: Colors.text, fontSize: 12, lineHeight: 18 },
  boxList: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  subItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  subItemLeft: { flex: 1, paddingRight: 8 },
  subItemTitle: { color: Colors.text, fontSize: 12, fontWeight: "700" },
  subItemDate: { color: Colors.muted, fontSize: 11, marginTop: 2 },
  smallBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgePending: { backgroundColor: "#FFF4E3" },
  badgePendingText: { color: Colors.warning },
  badgeSent: { backgroundColor: Colors.primaryLight },
  badgeSentText: { color: Colors.success },
  smallBadgeText: { fontSize: 10, fontWeight: "800" },
  moreText: { color: Colors.primary, fontSize: 11, fontWeight: "600" },
  versionCard: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: Colors.background,
  },
  versionNotes: { color: Colors.text, fontSize: 12, fontWeight: "700" },
  versionMeta: { color: Colors.muted, fontSize: 11, marginTop: 3 },
  actionsWrap: { marginTop: 22, gap: 10 },
  error: {
    marginTop: 12,
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  save: { marginTop: 18, marginBottom: 10 },
  deleteBtn: {
    marginTop: 4,
    paddingVertical: 13,
    borderRadius: 13,
    backgroundColor: "#FCECEC",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  deleteBtnText: { color: Colors.danger, fontSize: 13, fontWeight: "700" },
});
