import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { DocumentCard } from "@/components/dashboard/DocumentCard";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import { EmptyState } from "@/components/ui/EmptyState";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import { SearchInput } from "@/components/ui/SearchInput";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import Colors from "@/constants/Colors";
import { useAppData } from "@/context/AppDataContext";
import { getDocumentStatus } from "@/utils/documents";

const categories = ["Semua", "SIM", "STNK", "PBB"] as const;
const statuses = [
  "Semua",
  "Aktif",
  "Segera Jatuh Tempo",
  "Kedaluwarsa",
] as const;

export default function DocumentsScreen() {
  const router = useRouter();
  const { documents, compactView, refreshAll } = useAppData();
  const [query, setQuery] = useState("");
  const [category, setCategory] =
    useState<(typeof categories)[number]>("Semua");
  const [status, setStatus] = useState<(typeof statuses)[number]>("Semua");
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const filtered = useMemo(
    () =>
      documents.filter((document) => {
        const matchesQuery =
          `${document.title} ${document.owner} ${document.number}`
            .toLowerCase()
            .includes(query.trim().toLowerCase());
        return (
          matchesQuery &&
          (category === "Semua" || document.category === category) &&
          (status === "Semua" || getDocumentStatus(document) === status)
        );
      }),
    [documents, query, category, status]
  );

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={onRefresh}>
      <Text style={styles.title}>Dokumen Saya</Text>
      <Text style={styles.subtitle}>
        Cari dan pantau koleksi SIM, STNK, dan SPPT PBB-P2 tersimpan.
      </Text>

      <SearchInput
        value={query}
        onChangeText={setQuery}
        placeholder="Cari nama, nomor SIM, plat, atau NOP PBB"
      />

      <Text style={styles.filterLabel}>Kategori Dokumen</Text>
      <CategoryFilter
        options={categories}
        value={category}
        onChange={(value) =>
          setCategory(value as (typeof categories)[number])
        }
      />

      <Text style={styles.filterLabel}>Status Masa Berlaku</Text>
      <CategoryFilter
        options={statuses}
        value={status}
        onChange={(value) => setStatus(value as (typeof statuses)[number])}
      />

      <View style={styles.results}>
        <Text style={styles.count}>
          Menampilkan {filtered.length} dari {documents.length} dokumen
        </Text>
        <TouchableOpacity
          onPress={() => {
            setQuery("");
            setCategory("Semua");
            setStatus("Semua");
          }}
        >
          <Text style={styles.reset}>Atur ulang</Text>
        </TouchableOpacity>
      </View>

      {filtered.length ? (
        filtered.map((document) => (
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
          title="Tidak ada dokumen ditemukan"
          description={
            documents.length
              ? "Coba ubah kata pencarian atau filter."
              : "Mulai dengan memindai foto atau mengisi formulir manual."
          }
          actionTitle="Pindai Dokumen (OCR)"
          onAction={() => router.push("/scan")}
        />
      )}

      <View style={styles.actionRow}>
        <View style={styles.actionHalf}>
          <PrimaryButton
            title="Pindai OCR"
            onPress={() => router.push("/scan")}
          />
        </View>
        <View style={styles.actionHalf}>
          <SecondaryButton
            title="Input Manual"
            onPress={() => router.push("/add-manual")}
          />
        </View>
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
    lineHeight: 20,
  },
  filterLabel: {
    marginTop: 16,
    marginBottom: 8,
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  results: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 20,
    marginBottom: 12,
  },
  count: { color: Colors.text, fontSize: 12, fontWeight: "700" },
  reset: { color: Colors.primary, fontSize: 12, fontWeight: "700" },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  actionHalf: { flex: 1 },
});
