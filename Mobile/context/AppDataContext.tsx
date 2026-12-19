import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { mockDocuments } from "@/data/mockDocuments";
import {
  ApiError,
  checkBackendHealth,
  confirmOcrDocumentApi,
  createDocumentApi,
  deleteDocumentApi,
  fetchDocumentDetailApi,
  fetchDocumentsApi,
  fetchRemindersApi,
  getMeApi,
  loginApi,
  markDueRemindersApi,
  registerApi,
  scanOcrApi,
  updateDocumentApi,
  updateReminderStatusApi,
  type DocumentMutationPayload,
} from "@/services/api";
import {
  initializeNotificationsHandler,
  syncDeviceScheduledNotifications,
  triggerTestLocalNotification,
} from "@/services/notifications";
import {
  clearAuthSession,
  getDefaultApiBaseUrl,
  loadApiBaseUrl,
  loadAuthSession,
  loadCachedDocuments,
  loadOfflineModeFlag,
  loadPreferences,
  saveApiBaseUrl,
  saveAuthSession,
  saveCachedDocuments,
  saveOfflineModeFlag,
  savePreferences,
} from "@/services/storage";
import type {
  DocumentCategory,
  DocumentRecord,
  ExtractionMode,
  OcrScanPayload,
  ReminderRecord,
  ReminderStatus,
  UserProfile,
} from "@/types/document";
import {
  buildOfflineSampleOcrResult,
  generateLocalFullReminders,
} from "@/utils/documents";

const DEMO_USER: UserProfile = {
  id: 0,
  name: "Pengguna Demo",
  email: "demo@pindaimasa.local",
};

type AppDataValue = {
  // Auth & session
  authReady: boolean;
  isAuthenticated: boolean;
  isOfflineDemo: boolean;
  user: UserProfile | null;
  token: string | null;
  apiBaseUrl: string;
  isBackendReachable: boolean | null;

  // Data
  documents: DocumentRecord[];
  reminders: ReminderRecord[];
  isLoadingData: boolean;
  scheduledNotificationCount: number;

  // Preferences
  remindersEnabled: boolean;
  setRemindersEnabled: (enabled: boolean) => void;
  compactView: boolean;
  setCompactView: (enabled: boolean) => void;
  extractionMode: ExtractionMode;
  setExtractionMode: (mode: ExtractionMode) => void;

  // Auth actions
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  enterDemoMode: () => Promise<void>;
  signOut: () => Promise<void>;
  updateApiBaseUrl: (url: string) => Promise<boolean>;
  testServerConnection: (overrideUrl?: string) => Promise<boolean>;

  // Data actions
  refreshAll: () => Promise<void>;
  fetchDocumentDetail: (id: string) => Promise<DocumentRecord | null>;
  createManualDocument: (payload: DocumentMutationPayload) => Promise<DocumentRecord>;
  confirmOcrDocument: (
    payload: DocumentMutationPayload & {
      holder_name: string;
      raw_text: string;
      extracted_data: Record<string, unknown>;
      extraction_method?: string;
      confidence_score?: number | null;
    }
  ) => Promise<DocumentRecord>;
  updateDocument: (
    id: string,
    payload: DocumentMutationPayload,
    fallbackFields?: Record<string, string>
  ) => Promise<DocumentRecord>;
  deleteDocument: (id: string) => Promise<void>;

  // OCR & Reminder actions
  scanImageWithOcr: (params: {
    imageUri: string;
    fileName?: string;
    mimeType?: string;
    webFile?: File | null;
    documentType?: DocumentCategory | "AUTO";
    extractionMode?: ExtractionMode;
  }) => Promise<OcrScanPayload>;
  runSampleOcr: (
    sampleKey:
      | "KTP_CLEAN"
      | "KTP_NOISY"
      | "SIM_CLEAN"
      | "SIM_NOISY"
      | "STNK_CLEAN"
      | "STNK_NOISY"
  ) => OcrScanPayload;
  markReminderStatus: (id: string, status: ReminderStatus) => Promise<void>;
  markDueRemindersSent: () => Promise<number>;
  sendTestNotification: () => Promise<{ delivered: boolean; detail: string }>;
};

const AppDataContext = createContext<AppDataValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isOfflineDemo, setIsOfflineDemo] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState(getDefaultApiBaseUrl());
  const [isBackendReachable, setIsBackendReachable] = useState<boolean | null>(
    null
  );

  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [scheduledNotificationCount, setScheduledNotificationCount] =
    useState(0);

  const [remindersEnabled, setRemindersEnabledState] = useState(true);
  const [compactView, setCompactViewState] = useState(false);
  const [extractionMode, setExtractionModeState] =
    useState<ExtractionMode>("HYBRID");

  const persistPrefs = useCallback(
    async (
      next: Partial<{
        remindersEnabled: boolean;
        compactView: boolean;
        extractionMode: ExtractionMode;
      }>
    ) => {
      await savePreferences({
        remindersEnabled: next.remindersEnabled ?? remindersEnabled,
        compactView: next.compactView ?? compactView,
        extractionMode: next.extractionMode ?? extractionMode,
      });
    },
    [remindersEnabled, compactView, extractionMode]
  );

  const setRemindersEnabled = useCallback(
    (enabled: boolean) => {
      setRemindersEnabledState(enabled);
      void persistPrefs({ remindersEnabled: enabled });
    },
    [persistPrefs]
  );

  const setCompactView = useCallback(
    (enabled: boolean) => {
      setCompactViewState(enabled);
      void persistPrefs({ compactView: enabled });
    },
    [persistPrefs]
  );

  const setExtractionMode = useCallback(
    (mode: ExtractionMode) => {
      setExtractionModeState(mode);
      void persistPrefs({ extractionMode: mode });
    },
    [persistPrefs]
  );

  // Sinkronkan notifikasi lokal setiap daftar reminder atau preferensi berubah
  useEffect(() => {
    if (!authReady) return;
    if (!token && !isOfflineDemo) {
      void syncDeviceScheduledNotifications([], false).then(
        setScheduledNotificationCount
      );
      return;
    }
    void syncDeviceScheduledNotifications(reminders, remindersEnabled).then(
      setScheduledNotificationCount
    );
  }, [authReady, token, isOfflineDemo, reminders, remindersEnabled]);

  const loadFromServer = useCallback(
    async (activeBaseUrl: string, activeToken: string) => {
      setIsLoadingData(true);
      try {
        const [docs, rems] = await Promise.all([
          fetchDocumentsApi(activeBaseUrl, activeToken),
          fetchRemindersApi(activeBaseUrl, activeToken),
        ]);
        setDocuments(docs);
        setReminders(rems);
        setIsBackendReachable(true);
        await saveCachedDocuments(docs);
      } finally {
        setIsLoadingData(false);
      }
    },
    []
  );

  // Inisialisasi saat aplikasi dibuka
  useEffect(() => {
    initializeNotificationsHandler();

    (async () => {
      try {
        const [loadedUrl, prefs, offlineFlag, session] = await Promise.all([
          loadApiBaseUrl(),
          loadPreferences(),
          loadOfflineModeFlag(),
          loadAuthSession(),
        ]);

        setApiBaseUrl(loadedUrl);
        setRemindersEnabledState(prefs.remindersEnabled);
        setCompactViewState(prefs.compactView);
        setExtractionModeState(prefs.extractionMode);

        const healthy = await checkBackendHealth(loadedUrl);
        setIsBackendReachable(healthy);

        if (session.token && healthy) {
          try {
            const me = await getMeApi(loadedUrl, session.token);
            setToken(session.token);
            setUser(me);
            setIsOfflineDemo(false);
            await saveAuthSession(session.token, me);
            await loadFromServer(loadedUrl, session.token);
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
              await clearAuthSession();
            } else if (session.user) {
              // Token ada tapi gagal konek sementara -> gunakan cache lokal
              setToken(session.token);
              setUser(session.user);
              const cached = (await loadCachedDocuments()) ?? mockDocuments;
              setDocuments(cached);
              setReminders(generateLocalFullReminders(cached));
            }
          }
        } else if (session.token && !healthy && session.user) {
          setToken(session.token);
          setUser(session.user);
          const cached = (await loadCachedDocuments()) ?? mockDocuments;
          setDocuments(cached);
          setReminders(generateLocalFullReminders(cached));
        } else if (offlineFlag) {
          setIsOfflineDemo(true);
          setUser(DEMO_USER);
          const cached = (await loadCachedDocuments()) ?? mockDocuments;
          setDocuments(cached);
          setReminders(generateLocalFullReminders(cached));
        }
      } finally {
        setAuthReady(true);
      }
    })();
  }, [loadFromServer]);

  const testServerConnection = useCallback(
    async (overrideUrl?: string) => {
      const targetUrl = (overrideUrl ?? apiBaseUrl).trim().replace(/\/+$/, "");
      const ok = await checkBackendHealth(targetUrl);
      setIsBackendReachable(ok);
      return ok;
    },
    [apiBaseUrl]
  );

  const updateApiBaseUrl = useCallback(async (url: string) => {
    const clean = url.trim().replace(/\/+$/, "");
    setApiBaseUrl(clean);
    await saveApiBaseUrl(clean);
    const ok = await checkBackendHealth(clean);
    setIsBackendReachable(ok);
    return ok;
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const result = await loginApi(apiBaseUrl, email, password);
      await saveAuthSession(result.token, result.user);
      await saveOfflineModeFlag(false);
      setToken(result.token);
      setUser(result.user);
      setIsOfflineDemo(false);
      await loadFromServer(apiBaseUrl, result.token);
    },
    [apiBaseUrl, loadFromServer]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const result = await registerApi(apiBaseUrl, name, email, password);
      await saveAuthSession(result.token, result.user);
      await saveOfflineModeFlag(false);
      setToken(result.token);
      setUser(result.user);
      setIsOfflineDemo(false);
      await loadFromServer(apiBaseUrl, result.token);
    },
    [apiBaseUrl, loadFromServer]
  );

  const enterDemoMode = useCallback(async () => {
    await clearAuthSession();
    await saveOfflineModeFlag(true);
    setToken(null);
    setUser(DEMO_USER);
    setIsOfflineDemo(true);
    const cached = (await loadCachedDocuments()) ?? mockDocuments;
    setDocuments(cached);
    setReminders(generateLocalFullReminders(cached));
  }, []);

  const signOut = useCallback(async () => {
    await clearAuthSession();
    await saveOfflineModeFlag(false);
    await syncDeviceScheduledNotifications([], false);
    setToken(null);
    setUser(null);
    setIsOfflineDemo(false);
    setDocuments([]);
    setReminders([]);
    setScheduledNotificationCount(0);
  }, []);

  const refreshAll = useCallback(async () => {
    if (token && !isOfflineDemo) {
      await loadFromServer(apiBaseUrl, token);
      return;
    }
    if (isOfflineDemo) {
      const rems = generateLocalFullReminders(documents);
      setReminders(rems);
    }
  }, [apiBaseUrl, documents, isOfflineDemo, loadFromServer, token]);

  const fetchDocumentDetail = useCallback(
    async (id: string): Promise<DocumentRecord | null> => {
      if (token && !isOfflineDemo) {
        try {
          const detail = await fetchDocumentDetailApi(apiBaseUrl, token, id);
          setDocuments((curr) =>
            curr.map((item) => (item.id === id ? detail : item))
          );
          return detail;
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) return null;
        }
      }
      const local = documents.find((d) => d.id === id) ?? null;
      if (!local) return null;
      const localRems = reminders.filter((r) => r.documentId === id);
      return { ...local, reminders: localRems };
    },
    [apiBaseUrl, documents, isOfflineDemo, reminders, token]
  );

  const createManualDocument = useCallback(
    async (payload: DocumentMutationPayload): Promise<DocumentRecord> => {
      if (token && !isOfflineDemo) {
        const created = await createDocumentApi(apiBaseUrl, token, payload);
        await loadFromServer(apiBaseUrl, token);
        return created;
      }

      const localDoc: DocumentRecord = {
        id: `local-${Date.now()}`,
        category: payload.document_type,
        title: payload.document_name,
        owner: payload.holder_name ?? "",
        number: payload.document_number ?? "",
        issuedAt: payload.issue_date ?? undefined,
        ...(payload.document_type === "SIM"
          ? { expiresAt: payload.expiry_date ?? undefined }
          : {}),
        ...(payload.document_type === "STNK"
          ? {
              annualTaxDue: payload.annual_due_date ?? undefined,
              fiveYearDue: payload.expiry_date ?? undefined,
            }
          : {}),
        notes: payload.notes ?? undefined,
        fields: {
          ...(payload.document_type === "KTP"
            ? { NIK: payload.document_number ?? "", Nama: payload.holder_name ?? "" }
            : payload.document_type === "SIM"
            ? { "Nomor SIM": payload.document_number ?? "", Nama: payload.holder_name ?? "" }
            : {
                "Nomor polisi": payload.document_number ?? "",
                "Nama pemilik": payload.holder_name ?? "",
              }),
        },
        versions: [],
      };

      const nextDocs = [localDoc, ...documents];
      setDocuments(nextDocs);
      setReminders(generateLocalFullReminders(nextDocs));
      await saveCachedDocuments(nextDocs);
      return localDoc;
    },
    [apiBaseUrl, documents, isOfflineDemo, loadFromServer, token]
  );

  const confirmOcrDocument = useCallback(
    async (
      payload: DocumentMutationPayload & {
        holder_name: string;
        raw_text: string;
        extracted_data: Record<string, unknown>;
        extraction_method?: string;
        confidence_score?: number | null;
      }
    ): Promise<DocumentRecord> => {
      if (token && !isOfflineDemo) {
        const created = await confirmOcrDocumentApi(apiBaseUrl, token, payload);
        await loadFromServer(apiBaseUrl, token);
        return created;
      }
      return createManualDocument(payload);
    },
    [apiBaseUrl, createManualDocument, isOfflineDemo, loadFromServer, token]
  );

  const updateDocument = useCallback(
    async (
      id: string,
      payload: DocumentMutationPayload,
      fallbackFields?: Record<string, string>
    ): Promise<DocumentRecord> => {
      if (token && !isOfflineDemo) {
        const updated = await updateDocumentApi(apiBaseUrl, token, id, payload);
        await loadFromServer(apiBaseUrl, token);
        return updated;
      }

      const existing = documents.find((d) => d.id === id);
      const nextVersions = [...(existing?.versions ?? [])];
      if (
        existing &&
        (existing.number !== (payload.document_number ?? "") ||
          existing.expiresAt !== (payload.expiry_date ?? undefined) ||
          existing.fiveYearDue !== (payload.expiry_date ?? undefined) ||
          existing.annualTaxDue !== (payload.annual_due_date ?? undefined))
      ) {
        nextVersions.unshift({
          id: Date.now(),
          document_id: 0,
          previous_document_number: existing.number || null,
          new_document_number: payload.document_number,
          previous_expiry_date:
            existing.expiresAt ?? existing.fiveYearDue ?? null,
          new_expiry_date: payload.expiry_date,
          change_notes: "Pembaruan data/masa berlaku pada mode lokal.",
          changed_at: new Date().toISOString(),
        });
      }

      const nextDoc: DocumentRecord = {
        id,
        category: payload.document_type,
        title: payload.document_name,
        owner: payload.holder_name ?? "",
        number: payload.document_number ?? "",
        issuedAt: payload.issue_date ?? undefined,
        ...(payload.document_type === "SIM"
          ? { expiresAt: payload.expiry_date ?? undefined }
          : {}),
        ...(payload.document_type === "STNK"
          ? {
              annualTaxDue: payload.annual_due_date ?? undefined,
              fiveYearDue: payload.expiry_date ?? undefined,
            }
          : {}),
        notes: payload.notes ?? undefined,
        fields: fallbackFields ?? existing?.fields ?? {},
        versions: nextVersions,
      };

      const nextDocs = documents.map((d) => (d.id === id ? nextDoc : d));
      setDocuments(nextDocs);
      setReminders(generateLocalFullReminders(nextDocs));
      await saveCachedDocuments(nextDocs);
      return nextDoc;
    },
    [apiBaseUrl, documents, isOfflineDemo, loadFromServer, token]
  );

  const deleteDocument = useCallback(
    async (id: string): Promise<void> => {
      if (token && !isOfflineDemo) {
        await deleteDocumentApi(apiBaseUrl, token, id);
        await loadFromServer(apiBaseUrl, token);
        return;
      }
      const nextDocs = documents.filter((d) => d.id !== id);
      setDocuments(nextDocs);
      setReminders(generateLocalFullReminders(nextDocs));
      await saveCachedDocuments(nextDocs);
    },
    [apiBaseUrl, documents, isOfflineDemo, loadFromServer, token]
  );

  const scanImageWithOcr = useCallback(
    async (params: {
      imageUri: string;
      fileName?: string;
      mimeType?: string;
      webFile?: File | null;
      documentType?: DocumentCategory | "AUTO";
      extractionMode?: ExtractionMode;
    }): Promise<OcrScanPayload> => {
      const mode = params.extractionMode ?? extractionMode;
      if (token && !isOfflineDemo) {
        return scanOcrApi(apiBaseUrl, token, {
          ...params,
          extractionMode: mode,
        });
      }
      const cat =
        params.documentType && params.documentType !== "AUTO"
          ? params.documentType
          : "SIM";
      return buildOfflineSampleOcrResult(`${cat}_CLEAN`, mode);
    },
    [apiBaseUrl, extractionMode, isOfflineDemo, token]
  );

  const runSampleOcr = useCallback(
    (
      sampleKey:
        | "KTP_CLEAN"
        | "KTP_NOISY"
        | "SIM_CLEAN"
        | "SIM_NOISY"
        | "STNK_CLEAN"
        | "STNK_NOISY"
    ) => buildOfflineSampleOcrResult(sampleKey, extractionMode),
    [extractionMode]
  );

  const markReminderStatus = useCallback(
    async (id: string, status: ReminderStatus): Promise<void> => {
      if (token && !isOfflineDemo) {
        await updateReminderStatusApi(apiBaseUrl, token, id, status);
      }
      setReminders((curr) =>
        curr.map((r) => (r.id === id ? { ...r, status } : r))
      );
    },
    [apiBaseUrl, isOfflineDemo, token]
  );

  const markDueRemindersSent = useCallback(async (): Promise<number> => {
    if (token && !isOfflineDemo) {
      const count = await markDueRemindersApi(apiBaseUrl, token);
      await loadFromServer(apiBaseUrl, token);
      return count;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");

    let count = 0;
    setReminders((curr) =>
      curr.map((r) => {
        if (r.status === "PENDING" && r.reminderDate <= todayIso) {
          count += 1;
          return { ...r, status: "SENT" };
        }
        return r;
      })
    );
    return count;
  }, [apiBaseUrl, isOfflineDemo, loadFromServer, token]);

  const sendTestNotification = useCallback(async () => {
    const nextPending = reminders.find((r) => r.status === "PENDING");
    return triggerTestLocalNotification(nextPending);
  }, [reminders]);

  const isAuthenticated = Boolean(token || isOfflineDemo);

  const value = useMemo<AppDataValue>(
    () => ({
      authReady,
      isAuthenticated,
      isOfflineDemo,
      user,
      token,
      apiBaseUrl,
      isBackendReachable,
      documents,
      reminders,
      isLoadingData,
      scheduledNotificationCount,
      remindersEnabled,
      setRemindersEnabled,
      compactView,
      setCompactView,
      extractionMode,
      setExtractionMode,
      signIn,
      signUp,
      enterDemoMode,
      signOut,
      updateApiBaseUrl,
      testServerConnection,
      refreshAll,
      fetchDocumentDetail,
      createManualDocument,
      confirmOcrDocument,
      updateDocument,
      deleteDocument,
      scanImageWithOcr,
      runSampleOcr,
      markReminderStatus,
      markDueRemindersSent,
      sendTestNotification,
    }),
    [
      authReady,
      isAuthenticated,
      isOfflineDemo,
      user,
      token,
      apiBaseUrl,
      isBackendReachable,
      documents,
      reminders,
      isLoadingData,
      scheduledNotificationCount,
      remindersEnabled,
      setRemindersEnabled,
      compactView,
      setCompactView,
      extractionMode,
      setExtractionMode,
      signIn,
      signUp,
      enterDemoMode,
      signOut,
      updateApiBaseUrl,
      testServerConnection,
      refreshAll,
      fetchDocumentDetail,
      createManualDocument,
      confirmOcrDocument,
      updateDocument,
      deleteDocument,
      scanImageWithOcr,
      runSampleOcr,
      markReminderStatus,
      markDueRemindersSent,
      sendTestNotification,
    ]
  );

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  );
}

export function useAppData() {
  const value = useContext(AppDataContext);
  if (!value) {
    throw new Error("useAppData harus digunakan di dalam AppDataProvider.");
  }
  return value;
}
