import type { Decision, ReviewAction, ReviewStatus, Validation } from "./types.ts";

export const reviewer = "Alex Morgan";
export const reviewStatuses: readonly ReviewStatus[] = [
  "Needs Review",
  "Approved",
  "Information Requested",
  "Rejected",
  "Confirmed Duplicate",
];

export const decisionsToStatus: Partial<Record<Decision["action"], ReviewStatus>> = {
  "Approve Claim": "Approved",
  "Request Information": "Information Requested",
  "Reject Claim": "Rejected",
  "Confirm Duplicate": "Confirmed Duplicate",
};

export function reviewStatus(history: readonly Decision[], claimId: string): ReviewStatus {
  const dismissedMatches = new Set<string>();
  for (const entry of history) {
    if (entry.action === "Not a Duplicate") {
      if (entry.claimId === claimId && entry.matchId) dismissedMatches.add(entry.matchId);
      if (entry.matchId === claimId) dismissedMatches.add(entry.claimId);
    }
    if (entry.claimId !== claimId) continue;
    if (entry.action === "Confirm Duplicate" && entry.matchId && dismissedMatches.has(entry.matchId))
      continue;
    const status = decisionsToStatus[entry.action];
    if (status) return status;
  }
  return "Needs Review";
}

export function requiresNote(action: ReviewAction, validation: Validation) {
  return (
    action === "Reviewer note" ||
    action === "Request Information" ||
    action === "Reject Claim" ||
    (action === "Approve Claim" && validation.status !== "Clean")
  );
}

export function saveDecision(
  history: Decision[],
  claimId: string,
  action: ReviewAction,
  validation: Validation,
  note: string,
  matchId?: string,
): Decision[] {
  if (requiresNote(action, validation) && !note.trim())
    throw new Error("Enter a note before saving this decision.");
  if (
    (action === "Confirm Duplicate" || action === "Not a Duplicate") &&
    (!matchId || !validation.matches.includes(matchId))
  ) {
    throw new Error("Select a matching claim before saving this decision.");
  }
  return [
    {
      id: crypto.randomUUID(),
      claimId,
      action,
      reviewer,
      timestamp: new Date().toISOString(),
      note: note.trim(),
      matchId,
    },
    ...history,
  ];
}
