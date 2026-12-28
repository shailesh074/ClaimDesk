import type { Decision } from "./types.ts";

export const storageKey = "claimdesk.review-history.v1";

export function subscribeHistory(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageKey, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageKey, listener);
  };
}

export function historySnapshot() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return "unavailable";
  }
}

export function readHistory(raw = historySnapshot()): Decision[] {
  if (!raw) return [];
  const entries: unknown = JSON.parse(raw);
  if (!Array.isArray(entries) || !entries.every((entry) =>
    entry && typeof entry.id === "string" && typeof entry.claimId === "string"
    && typeof entry.action === "string" && typeof entry.reviewer === "string"
    && typeof entry.note === "string" && typeof entry.timestamp === "string"
    && Number.isFinite(Date.parse(entry.timestamp))
  )) throw new Error("Invalid review history.");
  return entries;
}

export function writeHistory(history: Decision[]) {
  localStorage.setItem(storageKey, JSON.stringify(history));
  window.dispatchEvent(new Event(storageKey));
}
