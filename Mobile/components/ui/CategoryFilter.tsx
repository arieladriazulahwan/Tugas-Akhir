import { ScrollView, StyleSheet, Text, TouchableOpacity } from "react-native";
import Colors from "@/constants/Colors";

export function CategoryFilter({ options, value, onChange }: { options: readonly string[]; value: string; onChange: (value: string) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}>{options.map((option) => { const selected = option === value; return <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => onChange(option)} style={[styles.chip, selected && styles.selected]}><Text style={[styles.label, selected && styles.selectedLabel]}>{option}</Text></TouchableOpacity>; })}</ScrollView>;
}

const styles = StyleSheet.create({ list: { gap: 8, paddingRight: 12 }, chip: { minHeight: 44, paddingHorizontal: 14, borderWidth: 1, borderColor: Colors.border, borderRadius: 22, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" }, selected: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary }, label: { color: Colors.muted, fontSize: 12, fontWeight: "600" }, selectedLabel: { color: Colors.primary } });
