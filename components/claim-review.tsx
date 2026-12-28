"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  CircleCheck,
  ClipboardCheck,
  FileText,
  FileX2,
  Info,
  MessageSquareMore,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { checkIcons, Status } from "@/components/status";
import { date, dateTime, money } from "@/lib/format";
import { requiresNote } from "@/lib/review";
import { DocumentViewer } from "./evidence";
import type { Claim, Decision, ReviewAction, ReviewStatus, Validation } from "@/lib/types";

type Props = {
  claim: Claim;
  matches: Claim[];
  validation: Validation;
  status: ReviewStatus;
  history: Decision[];
  notice: string;
  onClose: () => void;
  mine?: boolean;
  onSave: (action: ReviewAction, note: string, matchId?: string) => Promise<string | undefined>;
};

function ReceiptPreview({ claim, onRequest }: { claim: Claim; onRequest?: () => void }) {
  const receipt = claim.receipt;
  if (claim.documents?.length)
    return (
      <section>
        <h3 className="section-title">
          <FileText size={16} /> Receipt preview
        </h3>
        <DocumentViewer documents={claim.documents} />
      </section>
    );
  return (
    <section aria-labelledby="receipt-title">
      <h3 id="receipt-title" className="section-title">
        <FileText size={16} /> Receipt preview
      </h3>
      <div className="receipt-surface">
        {receipt ? (
          <div className="receipt-paper">
            <div className="receipt-merchant">{claim.merchant || "Merchant missing"}</div>
            <div className="receipt-subtitle">PURCHASE RECEIPT</div>
            <dl className="receipt-meta">
              <div>
                <dt>Receipt no.</dt>
                <dd>{receipt.number || <span className="missing">Missing</span>}</dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd className={receipt.date ? "" : "missing"}>{date(receipt.date)}</dd>
              </div>
            </dl>
            <dl className="receipt-items">
              {receipt.items.map((item) => (
                <div key={item.name}>
                  <dt>{item.name}</dt>
                  <dd>{money(item.price)}</dd>
                </div>
              ))}
              {receipt.tax !== undefined && (
                <div>
                  <dt>Tax</dt>
                  <dd>{money(receipt.tax)}</dd>
                </div>
              )}
            </dl>
            <div className="receipt-total">
              <span>Total</span>
              <strong>{money(receipt.total)}</strong>
            </div>
          </div>
        ) : (
          <div className="empty receipt-empty">
            <FileX2 size={26} />
            <strong>No receipt attached</strong>
            <p>Request the receipt to verify this claim’s amount.</p>
            {onRequest && (
              <Button variant="outline" size="sm" onClick={onRequest}>
                Request missing receipt
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function MatchComparison({ claim, match }: { claim: Claim; match: Claim }) {
  const rows = [
    ["Volunteer", claim.volunteer, match.volunteer],
    ["Merchant", claim.merchant, match.merchant],
    ["Expense date", date(claim.expenseDate), date(match.expenseDate)],
    ["Receipt total", money(claim.receipt?.total), money(match.receipt?.total)],
    ["Receipt no.", claim.receipt?.number || "Missing", match.receipt?.number || "Missing"],
    ["Submitted", date(claim.submitted), date(match.submitted)],
  ];
  return (
    <table className="match-table">
      <thead>
        <tr>
          <th scope="col">Field</th>
          <th scope="col">{claim.id}</th>
          <th scope="col">{match.id}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, first, second]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{first}</td>
            <td>{second}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ClaimReview({
  claim,
  matches,
  validation,
  status,
  history,
  notice,
  onClose,
  onSave,
  mine,
}: Props) {
  const [saving, setSaving] = useState(false);
  const canReview = !mine && (!claim.status || status === "Needs Review");
  const [compare, setCompare] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState(matches[0]?.id ?? "");
  const [decision, setDecision] = useState<ReviewAction | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const match = matches.find((item) => item.id === selectedMatch) ?? matches[0];
  const details = [
    ["Volunteer", claim.volunteer],
    ["Category", claim.category],
    ["Merchant", claim.merchant],
    ["Receipt number", claim.receipt?.number],
    ["Expense date", claim.expenseDate && date(claim.expenseDate)],
    ["Submitted", date(claim.submitted)],
  ];
  const needsNote = decision !== null && requiresNote(decision, validation);
  const pairDecision = decision === "Confirm Duplicate" || decision === "Not a Duplicate";
  const noteLabel =
    decision === "Approve Claim"
      ? "Justification"
      : decision === "Reject Claim"
        ? "Reason"
        : decision === "Request Information"
          ? "Message to volunteer"
          : decision === "Reviewer note"
            ? "Note visible to claimant"
            : "Note (optional)";

  function start(action: ReviewAction) {
    setNote("");
    setError("");
    setDecision(action);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision) return;
    setSaving(true);
    const failure = await onSave(decision, note, pairDecision ? match?.id : undefined);
    setSaving(false);
    if (failure) {
      setError(failure);
      return;
    }
    setDecision(null);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="review-drawer">
        <header className="drawer-header">
          <div className="drawer-id">
            {claim.id} <Status value={status} />
          </div>
          <DialogTitle>{claim.merchant || "Claim review"}</DialogTitle>
          <DialogDescription>Review the claim details, receipt, and validation results.</DialogDescription>
        </header>
        <div className="drawer-body">
          <div className="review-grid">
            <section aria-labelledby="details-title">
              <h3 id="details-title" className="section-title">
                <ClipboardCheck size={16} /> Claim details
              </h3>
              <dl className="detail-list">
                {details.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd className={value ? "" : "missing"}>{value || "Missing"}</dd>
                  </div>
                ))}
                <div className="detail-description">
                  <dt>Expense description</dt>
                  <dd className={claim.description ? "" : "missing"}>{claim.description || "Missing"}</dd>
                </div>
              </dl>
            </section>
            <ReceiptPreview
              claim={claim}
              onRequest={canReview ? () => start("Request Information") : undefined}
            />
          </div>
          <section className="validation-section" aria-labelledby="validation-title">
            <h3 id="validation-title" className="section-title">
              <Check size={17} /> Validation results <Status value={validation.status} />
            </h3>
            <dl className="amount-grid">
              <div>
                <dt>Claimed amount</dt>
                <dd>{money(claim.claimed)}</dd>
              </div>
              <div>
                <dt>Receipt amount</dt>
                <dd>{money(claim.receipt?.total)}</dd>
              </div>
              <div>
                <dt>Difference</dt>
                <dd className={validation.difference ? "amount-alert" : ""}>
                  {money(validation.difference === null ? null : Math.abs(validation.difference))}
                </dd>
              </div>
            </dl>
            {claim.documents && claim.documents.length > 1 && claim.receipt?.total != null && (
              <p className="subtle">
                {claim.documents.map((doc) => money(doc.fields.total)).join(" + ")} ={" "}
                {money(claim.receipt.total)}
              </p>
            )}
            <div className="check-list">
              {validation.checks.map((check, index) => {
                const Icon = checkIcons[check.severity];
                return (
                  <article key={check.name} className="check-row">
                    <span className={`check-icon check-${check.severity.toLowerCase()}`}>
                      <Icon size={17} />
                    </span>
                    <div className="check-content">
                      <div className="check-heading">
                        <h4>{check.name}</h4>
                        <span className={`check-severity check-${check.severity.toLowerCase()}`}>
                          {check.severity}
                        </span>
                      </div>
                      <p>
                        <strong>{check.result}.</strong> {check.explanation}
                      </p>
                      <p className="check-action">{check.action}</p>
                      {canReview && check.result === "Amount Mismatch" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="compare-toggle"
                          onClick={() => start("Request Information")}
                        >
                          Request clarification
                        </Button>
                      )}
                      {index === 0 && match && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="compare-toggle"
                            onClick={() => setCompare(!compare)}
                            aria-expanded={compare}
                            aria-controls="match-comparison"
                          >
                            <ArrowLeftRight size={14} /> Compare{" "}
                            {matches.length === 1 ? match.id : "matching claims"} <ChevronDown size={14} />
                          </Button>
                          {compare && (
                            <div id="match-comparison" className="comparison">
                              {matches.length > 1 && (
                                <label>
                                  Matching claim{" "}
                                  <select
                                    value={match.id}
                                    onChange={(event) => setSelectedMatch(event.target.value)}
                                  >
                                    {matches.map((item) => (
                                      <option key={item.id}>{item.id}</option>
                                    ))}
                                  </select>
                                </label>
                              )}
                              <MatchComparison claim={claim} match={match} />
                              <div className="review-grid">
                                <ReceiptPreview claim={claim} />
                                <ReceiptPreview claim={match} />
                              </div>
                              {canReview && (
                                <div className="comparison-actions">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => start("Not a Duplicate")}
                                  >
                                    Not a Duplicate
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => start("Confirm Duplicate")}
                                  >
                                    Confirm Duplicate
                                  </Button>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
          {history.length > 0 && (
            <section className="claim-history">
              <h3 className="section-title">Claim history</h3>
              {history.map((entry) => (
                <div key={entry.id} className="claim-history-entry">
                  <strong>
                    {entry.action}
                    {entry.matchId && ` · ${entry.matchId}`}
                  </strong>
                  <span>
                    {entry.reviewer} · {dateTime(entry.timestamp)}
                  </span>
                  {entry.note && <p>{entry.note}</p>}
                </div>
              ))}
            </section>
          )}
        </div>
        <footer className="drawer-footer">
          <div role="status">
            {notice && (
              <div className="inline-notice">
                <CircleCheck size={16} />
                {notice}
              </div>
            )}
          </div>
          {saving ? (
            <p role="status">Saving decision…</p>
          ) : decision ? (
            <form onSubmit={submit} className="decision-form">
              <div className="decision-title">
                <h3>{decision === "Approve Claim" && needsNote ? "Approve with justification" : decision}</h3>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Cancel decision"
                  onClick={() => setDecision(null)}
                  type="button"
                >
                  <X size={17} />
                </Button>
              </div>
              {pairDecision && (
                <label className="form-label">
                  Matching claim
                  <select
                    required
                    value={match?.id ?? ""}
                    onChange={(event) => setSelectedMatch(event.target.value)}
                  >
                    {matches.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.id} · {item.volunteer}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(needsNote || pairDecision) && (
                <label className="form-label">
                  {noteLabel}
                  <textarea
                    autoFocus
                    required={needsNote}
                    rows={2}
                    value={note}
                    maxLength={2000}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
              )}
              {decision === "Request Information" && (
                <p className="form-hint">
                  <Info size={14} /> The request is recorded in history for follow-up.
                </p>
              )}
              {error && (
                <p className="error-text" role="alert">
                  {error}
                </p>
              )}
              <div className="decision-buttons">
                <Button variant="outline" type="button" onClick={() => setDecision(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant={decision === "Reject Claim" ? "destructive" : "default"}>
                  Save decision
                </Button>
              </div>
            </form>
          ) : !canReview ? (
            <div className="spread">
              <p>
                {mine
                  ? "Another reviewer must review your claim."
                  : status === "Approved"
                    ? "Approved for reimbursement recording."
                    : status}
              </p>
              {!mine && (
                <Button variant="outline" onClick={() => start("Reviewer note")}>
                  Add note
                </Button>
              )}
            </div>
          ) : (
            <div className="drawer-actions">
              <div>
                <Button variant="ghost" onClick={() => start("Reviewer note")}>
                  Add note
                </Button>
                <Button variant="outline" onClick={() => start("Reject Claim")}>
                  Reject Claim
                </Button>
                {match && (
                  <Button variant="outline" onClick={() => start("Confirm Duplicate")}>
                    Confirm Duplicate
                  </Button>
                )}
              </div>
              <div>
                <Button variant="outline" onClick={() => start("Request Information")}>
                  <MessageSquareMore size={15} /> Request Information
                </Button>
                <Button
                  onClick={async () => {
                    if (requiresNote("Approve Claim", validation)) {
                      start("Approve Claim");
                    } else {
                      setSaving(true);
                      const failure = await onSave("Approve Claim", "");
                      setSaving(false);
                      if (failure) {
                        start("Approve Claim");
                        setError(failure);
                      }
                    }
                  }}
                >
                  <Check size={16} /> Approve Claim
                </Button>
              </div>
            </div>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
