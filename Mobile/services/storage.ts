import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { DocumentRecord, UserProfile } from "@/types/document";

const TOKEN_KEY = "pindaimasa_jwt_token";
const USER_KEY = "pindaimasa_user_profile";
const API_URL_KEY = "pindaimasa_api_base_url";
const PREFS_KEY = "pindaimasa_preferences";
const OFFLINE_MODE_KEY = "pindaimasa_offline_mode";
const CACHED_DOCS_KEY = "pindaimasa_cached_docs";

export type AppPreferences = {
  remindersEnabled: boolean;
  compactView: boolean;
};

async function setSecureItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    return null;
  }
  return SecureStore.getItemAsync(key);
}

async function deleteSecureItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveAuthSession(
  token: string,
  user: UserProfile
): Promise<void> {
  await setSecureItem(TOKEN_KEY, token);
  await setSecureItem(USER_KEY, JSON.stringify(user));
}

export async function loadAuthSession(): Promise<{
  token: string | null;
  user: UserProfile | null;
}> {
  const token = await getSecureItem(TOKEN_KEY);
  const rawUser = await getSecureItem(USER_KEY);
  let user: UserProfile | null = null;
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as UserProfile;
    } catch {
      user = null;
    }
  }
  return { token, user };
}

export async function clearAuthSession(): Promise<void> {
  await deleteSecureItem(TOKEN_KEY);
  await deleteSecureItem(USER_KEY);
}

function extractExpoDevHost(): string | null {
  const manifestExtra = Constants.manifest2?.extra as
    | { expoGo?: { debuggerHost?: string } }
    | undefined;
  const rawHostUri =
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost ??
    manifestExtra?.expoGo?.debuggerHost ??
    null;

  if (!rawHostUri) return null;
  const host = rawHostUri.split(":")[0]?.trim();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".exp.direct") ||
    host.endsWith(".expo.dev")
  ) {
    return null;
  }
  return host;
}

export function getDefaultApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");
  if (envUrl) return envUrl;

  if (Platform.OS !== "web") {
    const devHost = extractExpoDevHost();
    if (devHost) {
      return `http://${devHost}:4000/api`;
    }
  }

  if (Platform.OS === "android") {
    return "http://10.0.2.2:4000/api";
  }
  return "http://localhost:4000/api";
}

export async function saveApiBaseUrl(url: string): Promise<void> {
  await AsyncStorage.setItem(API_URL_KEY, url.trim().replace(/\/+$/, ""));
}

export async function loadApiBaseUrl(): Promise<string> {
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");
  if (envUrl) return envUrl;

  if (Platform.OS !== "web") {
    const devHost = extractExpoDevHost();
    if (devHost) {
      return `http://${devHost}:4000/api`;
    }
  }

  const saved = await AsyncStorage.getItem(API_URL_KEY);
  const trimmed = saved?.trim();
  if (trimmed && !trimmed.includes("10.0.2.2")) {
    return trimmed;
  }
  return getDefaultApiBaseUrl();
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export async function loadPreferences(): Promise<AppPreferences> {
  const raw = await AsyncStorage.getItem(PREFS_KEY);
  if (!raw) {
    return {
      remindersEnabled: true,
      compactView: false,
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      remindersEnabled: parsed.remindersEnabled ?? true,
      compactView: parsed.compactView ?? false,
    };
  } catch {
    return {
      remindersEnabled: true,
      compactView: false,
    };
  }
}

export async function saveOfflineModeFlag(isOffline: boolean): Promise<void> {
  await AsyncStorage.setItem(OFFLINE_MODE_KEY, isOffline ? "1" : "0");
}

export async function loadOfflineModeFlag(): Promise<boolean> {
  const raw = await AsyncStorage.getItem(OFFLINE_MODE_KEY);
  return raw === "1";
}

export async function saveCachedDocuments(
  docs: DocumentRecord[]
): Promise<void> {
  await AsyncStorage.setItem(CACHED_DOCS_KEY, JSON.stringify(docs));
}

export async function loadCachedDocuments(): Promise<DocumentRecord[] | null> {
  const raw = await AsyncStorage.getItem(CACHED_DOCS_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DocumentRecord[];
  } catch {
    return null;
  }
}
