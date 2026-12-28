import { money } from "./format.ts";
import type { Claim, Check, Decision, Validation } from "./types.ts";
import type { DocumentRecord } from "./document.ts";

const normalize = (value: string | null) =>
  value?.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase() ?? "";
const merchantKey = (value: string | null) => normalize(value).replace(/[^\p{L}\p{N}]/gu, "");
const hasAmount = (value: number | null): value is number => value !== null && Number.isFinite(value);
const paise = (value: number) => Math.round(value * 100);
export const tolerancePaise = 1;
export const confidenceThreshold = 0.8;

function nearMerchant(a: string, b: string) {
  // One substituted character in a long name, with independent receipt evidence.
  if (a.length < 9 || a.length !== b.length || a.slice(0, 3) !== b.slice(0, 3)) return false;
  return [...a].filter((character, i) => character !== b[i]).length === 1;
}

function fingerprints(claim: Claim) {
  if (claim.documents)
    return claim.documents.flatMap((doc) => {
      const versions = [doc.fields];
      if (doc.original) versions.push(doc.original.fields);
      return versions.map((fields) => ({
        merchant: merchantKey(fields.merchant),
        number: normalize(fields.receipt_number),
        date: fields.transaction_date,
        total: fields.total,
        currency: fields.currency,
        hash: doc.hash,
      }));
    });
  return claim.receipt
    ? [
        {
          merchant: merchantKey(claim.merchant),
          number: normalize(claim.receipt.number),
          date: claim.receipt.date,
          total: claim.receipt.total,
          currency: "INR",
          hash: "",
        },
      ]
    : [];
}

function matchEvidence(claim: Claim, candidate: Claim): Validation["evidence"][number] | undefined {
  const id = candidate.id;
  if (claim.id === id || claim.organizationId !== candidate.organizationId) return;
  let possible: Validation["evidence"][number] | undefined;
  const others = fingerprints(candidate);
  for (const a of fingerprints(claim))
    for (const b of others) {
      if (a.hash && a.hash === b.hash)
        return { id, reason: "Identical receipt file (SHA-256)", fields: ["File hash"], strength: "Strong" };
      if (!a.merchant || !b.merchant) continue;
      const sameName = a.merchant === b.merchant;
      const numbers = a.number && b.number;
      const sameNumber = numbers && a.number === b.number;
      const samePurchase =
        a.date &&
        a.date === b.date &&
        a.currency &&
        a.currency === b.currency &&
        hasAmount(a.total) &&
        hasAmount(b.total) &&
        paise(a.total) === paise(b.total);
      if (sameName && sameNumber)
        return {
          id,
          reason: `Receipt ${a.number.toUpperCase()} has the same merchant and receipt number`,
          fields: ["Merchant", "Receipt number"],
          strength: "Strong",
        };
      if (!samePurchase || (numbers && !sameNumber)) continue;
      if (sameName || (sameNumber && nearMerchant(a.merchant, b.merchant))) {
        possible = {
          id,
          reason: sameName
            ? "Same merchant, date, currency and receipt total"
            : "Similar merchant name with matching receipt number, date and total",
          fields: [
            sameName ? "Merchant" : "Similar merchant",
            "Date",
            "Currency",
            "Total",
            ...(sameNumber ? ["Receipt number"] : []),
          ],
          strength: "Moderate",
        };
      }
    }
  return possible;
}

export function verifiedTotal(documents: DocumentRecord[]) {
  let sum = 0;
  if (!documents.length) return null;
  for (const doc of documents) {
    const { currency, total } = doc.fields;
    if (!doc.verified || currency !== "INR" || !hasAmount(total) || doc.original?.multiple_currencies)
      return null;
    sum += paise(total);
  }
  return sum / 100;
}

export function validateClaim(
  claim: Claim,
  all: readonly Claim[],
  history: readonly Decision[] = [],
  tolerance = tolerancePaise,
): Validation {
  const receipt = claim.receipt;
  const documents = claim.documents;
  const available = documents ? documents.length > 0 : !!receipt;
  const total = documents ? verifiedTotal(documents) : (receipt?.total ?? null);
  const evidence: Validation["evidence"] = [];
  for (const other of all) {
    const match = matchEvidence(claim, other);
    if (!match) continue;
    const dismissed = history.some(
      (entry) =>
        entry.action === "Not a Duplicate" &&
        ((entry.claimId === claim.id &&
          entry.matchId === other.id &&
          entry.version === claim.version &&
          entry.matchVersion === other.version) ||
          (entry.claimId === other.id &&
            entry.matchId === claim.id &&
            entry.version === other.version &&
            entry.matchVersion === claim.version)),
    );
    if (!dismissed) evidence.push(match);
  }
  const matches = evidence.map((item) => item.id);
  const issues: string[] = [];
  if (!normalize(claim.volunteer)) issues.push("volunteer name");
  if (!normalize(claim.category)) issues.push("expense category");
  if (!normalize(claim.merchant)) issues.push("merchant");
  if (!claim.expenseDate || (!documents && receipt && !receipt.date)) issues.push("receipt date");
  if (!hasAmount(claim.claimed)) issues.push("claimed amount");
  if (!documents && receipt && !hasAmount(receipt.total)) issues.push("receipt amount");
  if (!normalize(claim.description)) issues.push("expense description");
  const hashes = new Set<string>();
  for (const [i, doc] of (documents ?? []).entries()) {
    const prefix = `Receipt ${i + 1}`;
    const { fields, original } = doc;
    if (!doc.verified) issues.push(`${prefix} needs confirmation`);
    if (doc.hash && hashes.has(doc.hash)) issues.push(`${prefix} repeats an attachment`);
    if (doc.hash) hashes.add(doc.hash);
    if (fields.merchant && merchantKey(fields.merchant) !== merchantKey(claim.merchant))
      issues.push(`${prefix} merchant differs from claim`);
    if (fields.transaction_date && fields.transaction_date !== claim.expenseDate)
      issues.push(`${prefix} date differs from claim`);
    for (const key of ["merchant", "transaction_date", "total", "currency"] as const) {
      const name = key === "transaction_date" ? "date" : key;
      const missing = key === "total" ? !hasAmount(fields.total) : !normalize(fields[key]);
      if (missing) issues.push(`${prefix} missing ${name}`);
      else if (
        original &&
        (original.confidence[key] < confidenceThreshold || original.fields[key] !== fields[key])
      )
        issues.push(`${prefix} ${name} was uncertain or corrected. Verify against the original`);
    }
    if (original && (original.warnings.length || original.overall < confidenceThreshold))
      issues.push(`${prefix} extraction needs manual verification`);
    if (fields.currency !== "INR" || original?.multiple_currencies)
      issues.push(`${prefix} needs currency verification`);
  }
  const difference =
    hasAmount(total) && hasAmount(claim.claimed) ? (paise(claim.claimed) - paise(total)) / 100 : null;
  const mismatch = difference !== null && Math.abs(paise(difference)) > tolerance;
  const checks: Check[] = [
    matches.length
      ? {
          name: "Duplicate check",
          result: "Possible Duplicate",
          severity: "Warning",
          explanation: evidence
            .map((item) => `${item.id} · ${item.reason} (${item.strength.toLowerCase()} match).`)
            .join(" "),
          action: "Compare the receipts and confirm or dismiss each match.",
        }
      : !available || (!documents && (!claim.expenseDate || !hasAmount(total)))
        ? {
            name: "Duplicate check",
            result: "Match unverified",
            severity: "Unverified",
            explanation: "Insufficient receipt evidence to compare purchases.",
            action: "Request the missing details.",
          }
        : {
            name: "Duplicate check",
            result: "No match found",
            severity: "Pass",
            explanation: "No other claim has matching receipt evidence requiring review.",
            action: "Continue reviewing the claim.",
          },
    issues.length
      ? {
          name: "Missing information check",
          result: "Missing Information",
          severity: "Warning",
          explanation:
            issues.length === 1 && issues[0] === "receipt date"
              ? "The receipt date is missing. Please request the missing information before recording this reimbursement."
              : "Check these details — " + issues.join(" · "),
          action: "Verify against the original and request clarification if needed.",
        }
      : {
          name: "Missing information check",
          result: "Details complete",
          severity: "Pass",
          explanation: "The required claim details are present.",
          action: "Continue reviewing the claim.",
        },
    difference === null
      ? {
          name: "Amount verification",
          result: "Amount unverified",
          severity: "Unverified",
          explanation: available
            ? "Every receipt needs a confirmed INR total. Missing, mixed or foreign currencies prevent comparison."
            : "The amount cannot be verified without a receipt.",
          action: "Request documentation of the INR amount.",
        }
      : !mismatch
        ? {
            name: "Amount verification",
            result: "Amounts match",
            severity: "Pass",
            explanation: `The claimed amount matches the ${money(total)} receipt total within ${money(tolerance / 100)}.`,
            action: "Continue reviewing the claim.",
          }
        : {
            name: "Amount verification",
            result: "Amount Mismatch",
            severity: "Critical",
            explanation: `The claimed amount is ${money(Math.abs(difference))} ${difference > 0 ? "higher" : "lower"} than the receipt total. Please verify this discrepancy.`,
            action: "Request clarification, approve with justification, or reject with a reason.",
          },
    available
      ? {
          name: "Receipt availability",
          result: "Receipt attached",
          severity: "Pass",
          explanation: `${documents?.length ?? 1} receipt(s) available for inspection.`,
          action: "Inspect the original receipt.",
        }
      : {
          name: "Receipt availability",
          result: "Missing Receipt",
          severity: "Critical",
          explanation: "No receipt was attached. The claimed amount cannot be verified.",
          action: "Request the missing receipt.",
        },
  ];
  const status = !available
    ? "Missing Receipt"
    : matches.length
      ? "Possible Duplicate"
      : mismatch
        ? "Amount Mismatch"
        : issues.length
          ? "Missing Information"
          : "Clean";
  return { status, checks, matches, evidence, difference };
}
