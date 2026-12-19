export type DocumentCategory = "KTP" | "SIM" | "STNK";

export type DocumentStatus = "Aktif" | "Segera Jatuh Tempo" | "Kedaluwarsa";

export type ExtractionMode = "HYBRID" | "BASELINE_NORM" | "BASELINE";

export type ReminderType =
  | "BEFORE_EXPIRY"
  | "ON_EXPIRY"
  | "AFTER_EXPIRY"
  | "ANNUAL_DUE";

export type ReminderStatus = "PENDING" | "SENT" | "CANCELLED";

export type UserProfile = {
  id: number;
  name: string;
  email: string;
  created_at?: string;
};

export type DocumentVersionRecord = {
  id: number;
  document_id: number;
  previous_document_number: string | null;
  new_document_number: string | null;
  previous_expiry_date: string | null;
  new_expiry_date: string | null;
  change_notes: string | null;
  changed_at: string | null;
};

export type ReminderRecord = {
  id: string;
  documentId: string;
  category: DocumentCategory;
  documentTitle: string;
  kind: string;
  reminderType: ReminderType;
  dueDate: string;
  reminderDate: string;
  status: ReminderStatus;
};

export type DocumentRecord = {
  id: string;
  category: DocumentCategory;
  title: string;
  owner: string;
  number: string;
  issuedAt?: string;
  expiresAt?: string;
  annualTaxDue?: string;
  fiveYearDue?: string;
  notes?: string;
  fields: Record<string, string>;
  versions?: DocumentVersionRecord[];
  reminders?: ReminderRecord[];
};

export type OcrClassification = {
  predicted_type: DocumentCategory;
  confidence_score: number;
  needs_manual_selection: boolean;
  scores?: Record<DocumentCategory, number>;
};

export type OcrScanPayload = {
  originalName?: string;
  classification: OcrClassification;
  effective_type: DocumentCategory | null;
  extraction_mode?: ExtractionMode;
  extractedText: string;
  extractedData: Record<string, any> | null;
};
