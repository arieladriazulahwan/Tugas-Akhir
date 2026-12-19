import { StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/Colors";
import type { DocumentStatus } from "@/types/document";

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const palette = status === "Kedaluwarsa" ? { background: "#FCECEC", text: Colors.danger } : status === "Segera Jatuh Tempo" ? { background: "#FFF4E3", text: Colors.warning } : { background: Colors.primaryLight, text: Colors.success };
  return <View style={[styles.badge, { backgroundColor: palette.background }]}><Text style={[styles.text, { color: palette.text }]}>{status}</Text></View>;
}

const styles = StyleSheet.create({ badge: { alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20 }, text: { fontSize: 11, lineHeight: 15, fontWeight: "700" } });
