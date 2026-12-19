import { StyleSheet, Text, TouchableOpacity } from "react-native";
import Colors from "@/constants/Colors";

export function SecondaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return <TouchableOpacity accessibilityRole="button" onPress={onPress} activeOpacity={0.8} style={styles.button}><Text style={styles.text}>{title}</Text></TouchableOpacity>;
}

const styles = StyleSheet.create({ button: { minHeight: 48, paddingHorizontal: 16, borderWidth: 1, borderColor: Colors.border, borderRadius: 13, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" }, text: { color: Colors.primary, fontSize: 14, fontWeight: "700" } });
