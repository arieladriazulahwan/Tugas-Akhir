import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/Colors";
import { PrimaryButton } from "@/components/ui/PrimaryButton";

export function EmptyState({ title, description, actionTitle, onAction }: { title: string; description: string; actionTitle?: string; onAction?: () => void }) {
  return <View style={styles.card}><View style={styles.icon}><Ionicons name="documents-outline" size={28} color={Colors.primary} /></View><Text style={styles.title}>{title}</Text><Text style={styles.description}>{description}</Text>{actionTitle && onAction ? <PrimaryButton title={actionTitle} onPress={onAction} style={styles.action} /> : null}</View>;
}

const styles = StyleSheet.create({ card: { alignItems: "center", backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1, borderRadius: 18, padding: 24, marginTop: 18 }, icon: { width: 56, height: 56, borderRadius: 16, backgroundColor: Colors.primaryLight, alignItems: "center", justifyContent: "center" }, title: { marginTop: 14, color: Colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" }, description: { marginTop: 7, color: Colors.muted, fontSize: 13, lineHeight: 19, textAlign: "center" }, action: { alignSelf: "stretch", marginTop: 18 } });
