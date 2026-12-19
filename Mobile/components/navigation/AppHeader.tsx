import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Colors from "@/constants/Colors";

export function AppHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const router = useRouter();
  return <View style={styles.row}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Kembali" onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={23} color={Colors.primary} /></TouchableOpacity><View style={styles.copy}><Text style={styles.title}>{title}</Text>{subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}</View></View>;
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", marginBottom: 20 }, back: { width: 44, height: 44, marginRight: 10, borderRadius: 14, backgroundColor: Colors.primaryLight, alignItems: "center", justifyContent: "center" }, copy: { flex: 1 }, title: { color: Colors.text, fontSize: 24, fontWeight: "800" }, subtitle: { marginTop: 4, color: Colors.muted, fontSize: 12, lineHeight: 17 } });
