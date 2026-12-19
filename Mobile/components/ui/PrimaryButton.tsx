import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, type ViewStyle } from "react-native";
import Colors from "@/constants/Colors";

export function PrimaryButton({ title, onPress, disabled = false, loading = false, style }: { title: string; onPress: () => void; disabled?: boolean; loading?: boolean; style?: ViewStyle }) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled || loading} onPress={onPress} activeOpacity={0.82} style={[styles.button, (disabled || loading) && styles.disabled, style]}>{loading ? <ActivityIndicator color={Colors.surface} /> : <Text style={styles.text}>{title}</Text>}</TouchableOpacity>;
}

const styles = StyleSheet.create({ button: { minHeight: 50, paddingHorizontal: 16, borderRadius: 13, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" }, disabled: { opacity: 0.58 }, text: { color: Colors.surface, fontSize: 14, fontWeight: "700" } });
