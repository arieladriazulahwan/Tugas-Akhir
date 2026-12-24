import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { AppHeader } from "@/components/navigation/AppHeader";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import Colors from "@/constants/Colors";
import { guideContent } from "@/data/mockGuides";
import type { DocumentCategory } from "@/types/document";

const categories: DocumentCategory[] = ["SIM", "STNK", "PBB"];

export default function GuideScreen() {
  const params = useLocalSearchParams<{ category?: string }>();
  const initialCategory: DocumentCategory =
    params.category === "PBB" || params.category === "STNK"
      ? params.category
      : "SIM";
  const [category, setCategory] = useState<DocumentCategory>(initialCategory);
  const content = guideContent[category];

  return (
    <ScreenContainer>
      <AppHeader
        title="Panduan Resmi Dokumen"
        subtitle="Persyaratan, regulasi, dan alur pengurusan resmi di Indonesia."
      />

      <View style={styles.tabs}>
        {categories.map((item) => (
          <TouchableOpacity
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: category === item }}
            onPress={() => setCategory(item)}
            style={[styles.tab, category === item && styles.tabSelected]}
          >
            <Text
              style={[
                styles.tabText,
                category === item && styles.tabTextSelected,
              ]}
            >
              {item === "PBB" ? "SPPT PBB" : item}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.metaCard}>
        <Text style={styles.institution}>{content.institution}</Text>
        <Text style={styles.legalBasis}>{content.legalBasis}</Text>
        <Text style={styles.feeNote}>Estimasi Biaya: {content.feeNote}</Text>
      </View>

      <Text style={styles.heading}>{content.title}</Text>
      <Text style={styles.body}>{content.summary}</Text>

      <Text style={styles.section}>Persyaratan Dokumen</Text>
      {content.requirements.map((item) => (
        <Bullet key={item} text={item} />
      ))}

      <Text style={styles.section}>Langkah Pengurusan</Text>
      {content.steps.map((item, index) => (
        <View key={item} style={styles.step}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>{index + 1}</Text>
          </View>
          <Text style={styles.stepText}>{item}</Text>
        </View>
      ))}

      <View style={styles.source}>
        <Text style={styles.sourceTitle}>Kanal Layanan Resmi</Text>
        {content.channels.map((ch) => (
          <Text key={ch} style={styles.channelLine}>
            • {ch}
          </Text>
        ))}
      </View>
    </ScreenContainer>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={styles.bullet}>
      <Text style={styles.dot}>•</Text>
      <Text style={styles.bulletText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: 8, marginBottom: 16 },
  tab: {
    flex: 1,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    alignItems: "center",
  },
  tabSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  tabText: { color: Colors.muted, fontSize: 13, fontWeight: "700" },
  tabTextSelected: { color: Colors.primary },
  metaCard: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: Colors.infoBackground,
  },
  institution: { color: Colors.infoText, fontSize: 13, fontWeight: "800" },
  legalBasis: {
    marginTop: 4,
    color: "#2C4C7E",
    fontSize: 12,
    fontWeight: "600",
  },
  feeNote: { marginTop: 6, color: "#4F6686", fontSize: 12, lineHeight: 17 },
  heading: {
    marginTop: 20,
    color: Colors.text,
    fontSize: 20,
    fontWeight: "800",
  },
  body: {
    marginTop: 7,
    color: Colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  section: {
    marginTop: 22,
    marginBottom: 10,
    color: Colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  bullet: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 9,
  },
  dot: { marginRight: 9, color: Colors.primary, fontSize: 17 },
  bulletText: { flex: 1, color: Colors.text, fontSize: 13, lineHeight: 20 },
  step: { flexDirection: "row", alignItems: "flex-start", marginBottom: 13 },
  stepNumber: {
    width: 27,
    height: 27,
    marginRight: 10,
    borderRadius: 14,
    backgroundColor: Colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumberText: { color: Colors.primary, fontSize: 12, fontWeight: "800" },
  stepText: { flex: 1, paddingTop: 3, color: Colors.text, fontSize: 13, lineHeight: 19 },
  source: {
    padding: 15,
    marginTop: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 15,
    backgroundColor: Colors.surface,
  },
  sourceTitle: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 6,
  },
  channelLine: {
    color: Colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
});
