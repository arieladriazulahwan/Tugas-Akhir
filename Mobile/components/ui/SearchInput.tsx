import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, TextInput, View } from "react-native";
import Colors from "@/constants/Colors";

export function SearchInput({ value, onChangeText, placeholder }: { value: string; onChangeText: (value: string) => void; placeholder: string }) {
  return <View style={styles.search}><Ionicons name="search-outline" size={19} color={Colors.muted} /><TextInput accessibilityLabel={placeholder} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={Colors.muted} style={styles.input} /></View>;
}

const styles = StyleSheet.create({ search: { flexDirection: "row", alignItems: "center", height: 50, paddingHorizontal: 13, marginTop: 20, borderWidth: 1, borderColor: Colors.border, borderRadius: 13, backgroundColor: Colors.surface }, input: { flex: 1, marginLeft: 9, color: Colors.text, fontSize: 14 } });
