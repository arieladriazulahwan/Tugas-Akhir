import { StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/Colors";

export function StatCard({
  label,
  value,
  caption,
  tone = "normal",
}: {
  label: string;
  value: number | string;
  caption: string;
  tone?: "normal" | "success" | "warning" | "danger";
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <Text
        style={[
          styles.value,
          tone === "success" && styles.success,
          tone === "warning" && styles.warning,
          tone === "danger" && styles.danger,
        ]}
      >
        {value}
      </Text>
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 0,
    padding: 15,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  label: {
    color: Colors.muted,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  value: {
    marginTop: 8,
    color: Colors.text,
    fontSize: 28,
    fontWeight: "800",
  },
  success: {
    color: Colors.success,
  },
  warning: {
    color: Colors.warning,
  },
  danger: {
    color: Colors.danger,
  },
  caption: {
    marginTop: 5,
    color: Colors.muted,
    fontSize: 11,
  },
});
