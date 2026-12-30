import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import {
  initialWindowMetrics,
  SafeAreaProvider,
} from "react-native-safe-area-context";
import Colors from "@/constants/Colors";
import { AppDataProvider, useAppData } from "@/context/AppDataContext";

function RootNavigator() {
  const { authReady, isAuthenticated } = useAppData();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!authReady) return;
    const currentRoute = segments[0];
    const inAuthGroup = currentRoute === "login" || currentRoute === "register";

    if (!isAuthenticated && !inAuthGroup) {
      router.replace("/login");
    } else if (isAuthenticated && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [authReady, isAuthenticated, router, segments]);

  if (!authReady) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.splashTitle}>PindaiMasa</Text>
        <Text style={styles.splashSubtitle}>Menyiapkan sesi aman Anda...</Text>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="scan" />
      <Stack.Screen name="ocr-review" />
      <Stack.Screen name="add-manual" />
      <Stack.Screen name="document-detail/[id]" />
      <Stack.Screen name="guide" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="dark" />
      <AppDataProvider>
        <RootNavigator />
      </AppDataProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.background,
    padding: 24,
  },
  splashTitle: {
    marginTop: 14,
    color: Colors.primary,
    fontSize: 22,
    fontWeight: "800",
  },
  splashSubtitle: {
    marginTop: 6,
    color: Colors.muted,
    fontSize: 13,
  },
});
