import type { OcrScanPayload } from "@/types/document";

export type PendingScanSession = {
  payload: OcrScanPayload;
  imageUri?: string;
};

let currentSession: PendingScanSession | null = null;

export function setPendingScanSession(session: PendingScanSession | null): void {
  currentSession = session;
}

export function getPendingScanSession(): PendingScanSession | null {
  return currentSession;
}
