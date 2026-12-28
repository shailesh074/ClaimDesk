import { blankReceipt, parseExtraction, verifyContent, verifyMetadata } from "../lib/document.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { claims } from "../lib/sample-data.ts";
import { validateClaim } from "../lib/validation.ts";
import { reviewStatus, saveDecision } from "../lib/review.ts";

const claim = (id) => claims.find((entry) => entry.id === id);
const validation = (id, history = []) => validateClaim(claim(id), claims, history);

test("all eight sample claims produce the expected result", () => {
  assert.deepEqual(
    claims.map(({ id }) => validation(id).status),
    [
      "Clean",
      "Possible Duplicate",
      "Missing Information",
      "Amount Mismatch",
      "Possible Duplicate",
      "Clean",
      "Missing Receipt",
      "Amount Mismatch",
    ],
  );
  assert.deepEqual(validation("CLM-102").matches, ["CLM-105"]);
  assert.deepEqual(validation("CLM-105").matches, ["CLM-102"]);
  assert.match(validation("CLM-103").checks[1].explanation, /receipt date is missing/);
  assert.equal(validation("CLM-104").difference, 250);
  assert.equal(validation("CLM-107").difference, null);
  assert.equal(validation("CLM-107").checks[2].severity, "Unverified");
  assert.equal(validation("CLM-108").difference, 150);
});

test("receipt prices and taxes add up to the displayed receipt totals", () => {
  for (const { receipt } of claims) {
    if (!receipt) continue;
    const itemsTotal = receipt.items.reduce((total, item) => total + item.price, 0);
    assert.equal(itemsTotal + (receipt.tax ?? 0), receipt.total);
  }
});

test("duplicate matching uses a receipt number when both entries have one", () => {
  const original = claim("CLM-102");
  const candidate = claim("CLM-105");
  const differentNumber = { ...candidate, receipt: { ...candidate.receipt, number: "GLC-2042" } };
  const noNumber = {
    ...candidate,
    merchant: " GREEN  LEAF CAFE ",
    receipt: { ...candidate.receipt, number: null },
  };
  assert.deepEqual(validateClaim(original, [original, differentNumber]).matches, []);
  assert.deepEqual(validateClaim(original, [original, noNumber]).matches, [candidate.id]);
});

test("approval, information request, rejection, and duplicate confirmation record review status", () => {
  const cases = [
    ["CLM-101", "Approve Claim", "", undefined, "Approved"],
    ["CLM-104", "Approve Claim", "Separate item verified.", undefined, "Approved"],
    [
      "CLM-103",
      "Request Information",
      "Please confirm the receipt date.",
      undefined,
      "Information Requested",
    ],
    ["CLM-104", "Reject Claim", "Receipt did not support the expense.", undefined, "Rejected"],
    ["CLM-105", "Confirm Duplicate", "Receipt already submitted.", "CLM-102", "Confirmed Duplicate"],
  ];
  for (const [id, action, note, matchId, status] of cases) {
    const entries = saveDecision([], id, action, validation(id), note, matchId);
    assert.equal(reviewStatus(entries, id), status);
    assert.equal(entries[0].reviewer, "Alex Morgan");
    assert.equal(entries[0].note, note);
    assert.equal(entries[0].matchId, matchId);
    assert.ok(Number.isFinite(Date.parse(entries[0].timestamp)));
  }
});

test("required notes and matching claim IDs are enforced", () => {
  for (const action of ["Approve Claim", "Reject Claim", "Request Information"]) {
    assert.throws(() => saveDecision([], "CLM-104", action, validation("CLM-104"), "   "), /Enter a note/);
  }
  assert.throws(
    () => saveDecision([], "CLM-102", "Confirm Duplicate", validation("CLM-102"), "", "CLM-101"),
    /matching claim/,
  );
});

test("dismissing a duplicate clears the flag in both directions without changing review status", () => {
  const history = saveDecision([], "CLM-102", "Not a Duplicate", validation("CLM-102"), "", "CLM-105");
  assert.equal(validation("CLM-102", history).status, "Clean");
  assert.equal(validation("CLM-105", history).status, "Clean");
  assert.equal(reviewStatus(history, "CLM-102"), "Needs Review");
});

test("dismissing a previously confirmed pair restores the preceding review status", () => {
  const confirmed = saveDecision([], "CLM-105", "Confirm Duplicate", validation("CLM-105"), "", "CLM-102");
  const dismissed = saveDecision(
    confirmed,
    "CLM-102",
    "Not a Duplicate",
    validation("CLM-102", confirmed),
    "",
    "CLM-105",
  );
  assert.equal(reviewStatus(dismissed, "CLM-105"), "Needs Review");
  assert.equal(dismissed.length, 2);
});

const attachment = (id, total, extra = {}) => ({
  id,
  hash: id,
  verified: true,
  original: null,
  fields: {
    ...blankReceipt(),
    merchant: "Market Store",
    total,
    currency: "INR",
    transaction_date: "2026-12-18",
    ...extra,
  },
});
const submission = (id, documents, organizationId = "club") => ({
  ...claim("CLM-101"),
  id,
  merchant: "Market Store",
  organizationId,
  documents,
  receipt: null,
});

test("multiple INR receipts are summed in paise and use the configured tolerance", () => {
  const entry = submission("A", [attachment("first", 200.01), attachment("second", 299.98)]);
  assert.equal(validateClaim(entry, []).status, "Clean");
  assert.equal(validateClaim(entry, [], [], 0).status, "Amount Mismatch");
  assert.equal(validateClaim(entry, []).difference, 0.01);
  entry.documents[1].fields.currency = "USD";
  assert.equal(validateClaim(entry, []).difference, null);
  assert.equal(validateClaim(entry, []).checks[2].severity, "Unverified");
  entry.documents[1].fields.currency = "INR";
  entry.documents[0].verified = false;
  assert.equal(validateClaim(entry, []).difference, null);
});
test("file evidence is strongest, organization-scoped and excludes self and missing values", () => {
  const a = submission("A", [attachment("one", 500)]);
  const b = submission("B", [attachment("one", null, { merchant: null, transaction_date: null })]);
  const c = submission("C", [attachment("one", 500)], "other");
  const d = submission("D", [attachment("two", 500, { transaction_date: null })]);
  const result = validateClaim(a, [a, b, c, d]);
  assert.deepEqual(result.matches, ["B"]);
  assert.deepEqual(result.evidence[0].fields, ["File hash"]);
  assert.equal(result.evidence[0].strength, "Strong");
});
test("merchant similarity requires corroboration and missing dates never match each other", () => {
  const a = submission("A", [attachment("one", 500, { receipt_number: "X1" })]);
  const b = submission("B", [attachment("two", 500, { receipt_number: "X1", merchant: "Markit Store" })]);
  assert.equal(validateClaim(a, [b]).evidence[0].strength, "Moderate");
  b.documents[0].fields.receipt_number = null;
  assert.deepEqual(validateClaim(a, [b]).matches, []);
  b.documents[0].fields.merchant = "Market Store";
  a.documents[0].fields.transaction_date = null;
  b.documents[0].fields.transaction_date = null;
  assert.deepEqual(validateClaim(a, [b]).matches, []);
});
test("unreadable and malformed extraction responses are rejected", () => {
  assert.throws(() => parseExtraction("not JSON"));
  assert.throws(() => parseExtraction("{}"));
  assert.throws(() => parseExtraction(JSON.stringify({ fields: blankReceipt() })));
});

test("uncertain and corrected receipt fields stay flagged, with nulls preserved", () => {
  const doc = attachment("receipt", 500);
  const fields = { ...doc.fields, merchant: null };
  const response = {
    fields,
    confidence: Object.fromEntries(Object.keys(fields).map(key => [key, key === "merchant" ? 0 : 0.95])),
    overall: 0.9, missing: ["merchant"], warnings: [], multiple_currencies: false,
  };
  doc.original = parseExtraction(JSON.stringify(response));
  assert.equal(doc.original.fields.merchant, null);
  const claim = submission("A", [doc]);
  assert.match(validateClaim(claim, []).checks[1].explanation, /merchant was uncertain or corrected/);
  doc.original.multiple_currencies = true;
  assert.equal(validateClaim(claim, []).difference, null);
  assert.throws(() => parseExtraction(JSON.stringify({ ...response, overall: 1.01 })));
  assert.throws(() => parseExtraction(JSON.stringify({ ...response, approval: true })));
});
test("file signatures, extensions, size and MIME type must agree", () => {
  assert.equal(verifyMetadata({ name: "ticket.JPEG", size: 30, type: "image/jpeg" }), "jpeg");
  assert.throws(() => verifyMetadata({ name: "ticket.png", size: 30, type: "image/jpeg" }));
  assert.throws(() => verifyMetadata({ name: "ticket.pdf", size: 10485761, type: "application/pdf" }));
  verifyContent(new TextEncoder().encode("%PDF-1.7"), "application/pdf");
  assert.throws(() => verifyContent(new Uint8Array([1, 2, 3]), "image/jpeg"));
});
