import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Colors from "@/constants/Colors";
import type { ReminderRecord } from "@/types/document";
import { daysUntil, formatDate } from "@/utils/documents";

export function ReminderCard({
  reminder,
  onPress,
  compact = false,
}: {
  reminder: ReminderRecord;
  onPress: () => void;
  compact?: boolean;
}) {
  const remainingTrigger = daysUntil(reminder.reminderDate);
  const remainingDue = daysUntil(reminder.dueDate);
  const isOverdue = remainingDue < 0 || reminder.reminderType === "AFTER_EXPIRY";
  const isSent = reminder.status === "SENT";

  return (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={onPress}
      activeOpacity={0.78}
      style={styles.card}
    >
      <View
        style={[
          styles.icon,
          isOverdue && styles.iconOverdue,
          isSent && styles.iconSent,
        ]}
      >
        <Ionicons
          name={isSent ? "checkmark-done-outline" : "notifications-outline"}
          size={20}
          color={
            isSent
              ? Colors.success
              : isOverdue
              ? Colors.danger
              : Colors.warning
          }
        />
      </View>

      <View style={styles.info}>
        <View style={styles.topRow}>
          <Text style={styles.title} numberOfLines={1}>
            {reminder.kind}
          </Text>
          <View
            style={[
              styles.statusTag,
              isSent ? styles.statusSentBg : styles.statusPendingBg,
            ]}
          >
            <Text
              style={[
                styles.statusTagText,
                isSent ? styles.statusSentText : styles.statusPendingText,
              ]}
            >
              {isSent ? "Terkirim" : "Pending"}
            </Text>
          </View>
        </View>

        <Text style={styles.document} numberOfLines={1}>
          {reminder.category} · {reminder.documentTitle}
        </Text>

        <Text style={styles.date}>
          Jadwal Notif: {formatDate(reminder.reminderDate)}
          {!compact ? ` (Target: ${formatDate(reminder.dueDate)})` : ""}
        </Text>

        {!compact ? (
          <Text
            style={[
              styles.state,
              isOverdue && styles.overdue,
              isSent && styles.sentState,
            ]}
          >
            {remainingDue < 0
              ? `Target lewat ${Math.abs(remainingDue)} hari`
              : remainingDue === 0
              ? "Target jatuh tempo hari ini!"
              : remainingTrigger === 0
              ? `Notifikasi hari ini (${remainingDue} hari menuju target)`
              : remainingTrigger > 0
              ? `Dipicu ${remainingTrigger} hari lagi`
              : `${remainingDue} hari menuju target`}
          </Text>
        ) : null}
      </View>

      <Ionicons name="chevron-forward" size={19} color={Colors.muted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    marginBottom: 11,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    backgroundColor: Colors.surface,
  },
  icon: {
    width: 42,
    height: 42,
    marginRight: 12,
    borderRadius: 13,
    backgroundColor: "#FFF4E3",
    alignItems: "center",
    justifyContent: "center",
  },
  iconOverdue: {
    backgroundColor: "#FCECEC",
  },
  iconSent: {
    backgroundColor: Colors.primaryLight,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    flex: 1,
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  statusTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  statusPendingBg: {
    backgroundColor: "#FFF4E3",
  },
  statusPendingText: {
    color: Colors.warning,
  },
  statusSentBg: {
    backgroundColor: Colors.primaryLight,
  },
  statusSentText: {
    color: Colors.success,
  },
  statusTagText: {
    fontSize: 10,
    fontWeight: "700",
  },
  document: {
    marginTop: 3,
    color: Colors.muted,
    fontSize: 12,
  },
  date: {
    marginTop: 4,
    color: Colors.text,
    fontSize: 12,
    fontWeight: "600",
  },
  state: {
    marginTop: 4,
    color: Colors.warning,
    fontSize: 11,
    fontWeight: "700",
  },
  overdue: {
    color: Colors.danger,
  },
  sentState: {
    color: Colors.muted,
  },
});
