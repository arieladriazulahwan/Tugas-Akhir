import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { StatusBadge } from "@/components/ui/StatusBadge";
import Colors from "@/constants/Colors";
import type { DocumentRecord } from "@/types/document";
import { formatDate, getDocumentStatus } from "@/utils/documents";

const icons = {
  SIM: "car-outline",
  STNK: "document-text-outline",
  PBB: "home-outline",
} as const;

export function DocumentCard({
  document,
  onPress,
  compact = false,
}: {
  document: DocumentRecord;
  onPress: () => void;
  compact?: boolean;
}) {
  const status = getDocumentStatus(document);

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`Buka ${document.title}, ${document.owner}`}
      onPress={onPress}
      activeOpacity={0.78}
      style={[styles.card, compact && styles.compact]}
    >
      <View style={[styles.icon, compact && styles.iconCompact]}>
        <Ionicons name={icons[document.category]} size={23} color={Colors.primary} />
      </View>

      <View style={styles.info}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {document.title}
          </Text>
          <View style={styles.typePill}>
            <Text style={styles.typePillText}>
              {document.category === "PBB" ? "SPPT PBB" : document.category}
            </Text>
          </View>
        </View>

        <Text style={styles.owner} numberOfLines={1}>
          {document.owner || "Pemilik belum diisi"}
        </Text>
        <Text style={styles.number}>
          {document.number || "Nomor dokumen belum diisi"}
        </Text>

        {document.category === "STNK" ? (
          <View style={styles.dualDates}>
            <Text style={styles.date}>
              Pajak PKB (1 Thn): {formatDate(document.annualTaxDue)}
            </Text>
            <Text style={styles.subDate}>
              Plat TNKB (5 Thn): {formatDate(document.fiveYearDue)}
            </Text>
          </View>
        ) : document.category === "PBB" ? (
          <Text style={styles.date}>
            Jatuh Tempo PBB (1 Thn): {formatDate(document.expiresAt)}
          </Text>
        ) : (
          <Text style={styles.date}>
            Berlaku sampai (5 Thn): {formatDate(document.expiresAt)}
          </Text>
        )}

        <View style={styles.badgeWrap}>
          <StatusBadge status={status} />
        </View>
      </View>

      <Ionicons name="chevron-forward" size={20} color={Colors.muted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 14,
    marginBottom: 11,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    backgroundColor: Colors.surface,
  },
  compact: {
    padding: 10,
    marginBottom: 7,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: Colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  iconCompact: {
    width: 38,
    height: 38,
    marginRight: 9,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    flex: 1,
    color: Colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  typePill: {
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typePillText: {
    color: Colors.primary,
    fontSize: 10,
    fontWeight: "800",
  },
  owner: {
    marginTop: 4,
    color: Colors.muted,
    fontSize: 12,
  },
  number: {
    marginTop: 3,
    color: Colors.text,
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  dualDates: {
    marginTop: 6,
  },
  date: {
    marginTop: 6,
    color: Colors.muted,
    fontSize: 12,
  },
  subDate: {
    marginTop: 2,
    color: Colors.muted,
    fontSize: 11,
  },
  lifetimeText: {
    marginTop: 6,
    color: Colors.primaryDark,
    fontSize: 12,
    fontWeight: "600",
  },
  badgeWrap: {
    marginTop: 8,
  },
});
