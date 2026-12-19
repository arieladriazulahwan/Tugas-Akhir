import { StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/Colors";

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return <View style={styles.row}><Text style={styles.title}>{title}</Text>{action}</View>;
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 24, marginBottom: 12 }, title: { fontSize: 18, fontWeight: "700", color: Colors.text } });
