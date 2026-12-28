"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  ClipboardList,
  Clock3,
  FileSearch,
  History,
  ReceiptText,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { ClaimReview } from "@/components/claim-review";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { claims as sampleClaims } from "@/lib/sample-data";
import type { Portal, Send } from "@/lib/portal";
import { Personal, Admin } from "./team";
import type { DocumentRecord } from "@/lib/document";
import { date, dateTime, money } from "@/lib/format";
import { reviewStatus, reviewStatuses, saveDecision } from "@/lib/review";
import { readHistory, storageKey, writeHistory } from "@/lib/storage";
import { validateClaim } from "@/lib/validation";
import type { Decision, ReviewAction } from "@/lib/types";

const validationStatuses = [
  "Clean",
  "Possible Duplicate",
  "Missing Information",
  "Amount Mismatch",
  "Missing Receipt",
];
const sorts = [
  ["priority", "Priority"],
  ["amount-high", "Amount: high to low"],
  ["amount-low", "Amount: low to high"],
  ["date-new", "Submitted: newest"],
  ["date-old", "Submitted: oldest"],
];

function loadHistory() {
  try {
    return { entries: readHistory(), error: "" };
  } catch {
    return {
      entries: [],
      error: "Saved review history could not be loaded. Reset demo data to start a new history.",
    };
  }
}

export function Workspace({
  portal,
  send,
  refresh,
  signout,
  localUpload,
  resetDemo,
}: {
  portal: Portal;
  send: Send;
  refresh: () => Promise<void>;
  signout?: () => void;
  localUpload?: (file: File) => Promise<DocumentRecord>;
  resetDemo?: () => void;
}) {
  const demo = !!localUpload;
  const { me } = portal;
  const claims = demo ? [...portal.claims, ...sampleClaims] : portal.claims;
  const categories = [...new Set([...portal.categories, ...claims.map((c) => c.category)])].sort();
  const [{ entries: localEntries, error: storageError }, setHistory] = useState<{
    entries: Decision[];
    error: string;
  }>({ entries: [], error: "" });
  const entries = demo
    ? [...portal.entries, ...localEntries].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    : portal.entries.filter((entry) => entry.claimId);
  const [view, setView] = useState<"claims" | "history" | "personal" | "admin">(
    me.role === "claimant" ? "personal" : "claims",
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [sort, setSort] = useState("priority");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetError, setResetError] = useState("");
  const [notice, setNotice] = useState("");
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const workspaceHeading = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (!demo) return;
    setHistory(loadHistory());
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setHistory(loadHistory());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [demo]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const rows = useMemo(
    () =>
      claims.map((claim) => ({
        claim,
        validation: validateClaim(claim, claims, entries),
        status: claim.status ?? reviewStatus(entries, claim.id),
      })),
    [entries, claims],
  );
  const active = rows.find((row) => row.claim.id === activeId);
  const needsReview = rows.filter(
    (row) => row.status === "Needs Review" || row.status === "Information Requested",
  ).length;
  const approved = rows.filter((row) => row.status === "Approved").length;
  const flagged = rows.filter((row) => row.validation.status !== "Clean").length;
  const metrics = [
    {
      name: "Total Claims",
      count: rows.length,
      description: "Submitted reimbursements",
      icon: ClipboardList,
      color: "blue",
    },
    {
      name: "Needs Review",
      count: needsReview,
      description: "Awaiting a final decision",
      icon: Clock3,
      color: "amber",
    },
    { name: "Approved", count: approved, description: "Ready to record", icon: CircleCheck, color: "green" },
    {
      name: "Flagged Issues",
      count: flagged,
      description: "Claims with validation flags",
      icon: ShieldAlert,
      color: "red",
    },
  ];

  const query = search.trim().toLowerCase();
  const filtered = rows
    .filter(
      ({ claim, status, validation }) =>
        (!query ||
          [claim.id, claim.volunteer, claim.merchant].some((value) => value.toLowerCase().includes(query))) &&
        (!statusFilter || statusFilter === status || statusFilter === validation.status) &&
        (!categoryFilter || categoryFilter === claim.category),
    )
    .sort((a, b) => {
      switch (sort) {
        case "amount-high":
          return (b.claim.claimed ?? -Infinity) - (a.claim.claimed ?? -Infinity);
        case "amount-low":
          return (a.claim.claimed ?? Infinity) - (b.claim.claimed ?? Infinity);
        case "date-new":
          return b.claim.submitted.localeCompare(a.claim.submitted);
        case "date-old":
          return a.claim.submitted.localeCompare(b.claim.submitted);
        default:
          return (
            Number(a.validation.status === "Clean") - Number(b.validation.status === "Clean") ||
            a.claim.id.localeCompare(b.claim.id)
          );
      }
    });

  function openClaim(id: string, button: HTMLButtonElement) {
    returnFocus.current = button;
    setNotice("");
    setActiveId(id);
  }

  function closeClaim() {
    setActiveId(null);
    requestAnimationFrame(() => {
      const target = returnFocus.current?.isConnected ? returnFocus.current : workspaceHeading.current;
      target?.focus();
    });
  }

  async function record(action: ReviewAction, note: string, matchId?: string) {
    if (!active) return "Select a claim before saving.";
    if (storageError) return storageError;
    try {
      if (!demo || active.claim.documents) {
        await send("review", { id: active.claim.id, action, note, match: matchId });
        await refresh();
        setNotice(active.claim.id + " · Decision saved");
        return;
      }
      const latestHistory = readHistory();
      const next = saveDecision(
        latestHistory,
        active.claim.id,
        action,
        validateClaim(active.claim, claims, latestHistory),
        note,
        matchId,
      );
      writeHistory(next);
      setHistory({ entries: next, error: "" });
      setNotice(`${active.claim.id} · ${action === "Approve Claim" ? "Claim approved" : "Decision saved"}`);
    } catch (error) {
      return error instanceof Error ? error.message : "The decision could not be saved.";
    }
  }

  function reset() {
    try {
      writeHistory([]);
      resetDemo?.();
      setHistory({ entries: [], error: "" });
      clearFilters();
      setResetOpen(false);
      setNotice("Demo data restored");
    } catch {
      setResetError("The browser could not reset the saved history.");
    }
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("");
    setCategoryFilter("");
    setSort("priority");
  }

  return (
    <>
      <header className="app-header">
        <div className="shell header-inner">
          <button
            className="brand"
            onClick={() => setView(me.role === "claimant" ? "personal" : "claims")}
            aria-label="ClaimDesk workspace"
          >
            <span className="brand-mark">
              <ReceiptText size={21} strokeWidth={1.9} />
            </span>
            <span>ClaimDesk</span>
          </button>
          <nav className="main-nav" aria-label="Workspace">
            {me.role !== "claimant" && (
              <>
                <button
                  className={view === "claims" ? "selected" : ""}
                  aria-current={view === "claims" ? "page" : undefined}
                  onClick={() => setView("claims")}
                >
                  <ClipboardList size={16} /> Review queue
                </button>
                <button
                  className={view === "history" ? "selected" : ""}
                  aria-current={view === "history" ? "page" : undefined}
                  onClick={() => setView("history")}
                >
                  <History size={16} /> Review history
                </button>
              </>
            )}
            <button className={view === "personal" ? "selected" : ""} onClick={() => setView("personal")}>
              <ReceiptText size={16} /> My claims
            </button>
            {me.role === "admin" && (
              <button className={view === "admin" ? "selected" : ""} onClick={() => setView("admin")}>
                Organization
              </button>
            )}
          </nav>
          <div className="reviewer">
            <span className="avatar" aria-hidden="true">
              {me.display_name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{me.display_name}</strong>
              <small>{demo ? "Demo reviewer" : me.role + " · " + portal.organization}</small>
            </div>
            {signout && (
              <Button variant="ghost" size="sm" onClick={signout}>
                Sign out
              </Button>
            )}
          </div>
        </div>
      </header>
      <main className="shell main">
        {view === "personal" ? (
          <Personal portal={portal} send={send} refresh={refresh} localUpload={localUpload} />
        ) : view === "admin" ? (
          <Admin portal={portal} send={send} refresh={refresh} />
        ) : (
          <>
            <div className="page-heading">
              <div>
                <h1 ref={workspaceHeading} tabIndex={-1}>
                  {view === "claims" ? "Reimbursement Review Workspace" : "Review history"}
                </h1>
                <p>
                  {view === "claims"
                    ? "Review submitted claims, verify receipts, and record your decisions."
                    : "See the decisions and follow-up notes recorded for each claim."}
                </p>
              </div>
              {demo ? (
                <Button
                  variant="outline"
                  onClick={(event) => {
                    returnFocus.current = event.currentTarget;
                    setResetError("");
                    setResetOpen(true);
                  }}
                >
                  <RotateCcw size={15} /> Reset demo data
                </Button>
              ) : (
                <Button variant="outline" onClick={() => void refresh()}>
                  <RotateCcw size={15} /> Refresh
                </Button>
              )}
            </div>
            {storageError && (
              <div className="storage-error" role="alert">
                <AlertCircle size={17} /> {storageError}
              </div>
            )}
            {view === "claims" ? (
              <>
                <section className="metrics" aria-label="Claim summary">
                  {metrics.map(({ name, count, description, icon: Icon, color }) => (
                    <article className="metric" key={name}>
                      <div className="metric-top">
                        <h2>{name}</h2>
                        <span className={`tile tile-${color}`}>
                          <Icon size={18} strokeWidth={1.8} />
                        </span>
                      </div>
                      <div className="metric-number">{count}</div>
                      <p>{description}</p>
                    </article>
                  ))}
                </section>
                <section className="queue panel" aria-labelledby="claims-title">
                  <div className="queue-heading">
                    <h2 id="claims-title">Claims</h2>
                    <p>Inspect claims and resolve validation flags.</p>
                  </div>
                  <div className="filters">
                    <div className="search">
                      <Search size={16} aria-hidden="true" />
                      <input
                        type="search"
                        aria-label="Search claims"
                        placeholder="Search by volunteer, merchant, or ID…"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                      {search && (
                        <button
                          className="clear-search"
                          aria-label="Clear search"
                          onClick={() => setSearch("")}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                    <div className="filter-selects">
                      <label className="select-wrap">
                        <span className="sr-only">Filter by status</span>
                        <select
                          value={statusFilter}
                          onChange={(event) => setStatusFilter(event.target.value)}
                        >
                          <option value="">All statuses</option>
                          <optgroup label="Validation">
                            {validationStatuses.map((value) => (
                              <option key={value}>{value}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Review">
                            {reviewStatuses.map((value) => (
                              <option key={value}>{value}</option>
                            ))}
                          </optgroup>
                        </select>
                        <ChevronDown size={15} />
                      </label>
                      <label className="select-wrap">
                        <span className="sr-only">Filter by category</span>
                        <select
                          value={categoryFilter}
                          onChange={(event) => setCategoryFilter(event.target.value)}
                        >
                          <option value="">All categories</option>
                          {categories.map((value) => (
                            <option key={value}>{value}</option>
                          ))}
                        </select>
                        <ChevronDown size={15} />
                      </label>
                      <label className="select-wrap sort-select">
                        <ArrowDownUp className="sort-icon" size={14} />
                        <span className="sr-only">Sort claims</span>
                        <select value={sort} onChange={(event) => setSort(event.target.value)}>
                          {sorts.map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={15} />
                      </label>
                    </div>
                  </div>
                  {filtered.length ? (
                    <div className="table-scroll">
                      <table className="claims-table">
                        <thead>
                          <tr>
                            {[
                              "Claim ID",
                              "Volunteer",
                              "Category",
                              "Merchant",
                              "Claimed amount",
                              "Receipt amount",
                              "Validation status",
                              "Review status",
                              "Action",
                            ].map((header) => (
                              <th key={header} scope="col">
                                {header}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.map(({ claim, status, validation }) => (
                            <tr key={claim.id}>
                              <td data-label="Claim ID">
                                <span className="claim-id">{claim.id}</span>
                              </td>
                              <td data-label="Volunteer" className="volunteer-cell">
                                {claim.volunteer}
                              </td>
                              <td data-label="Category">
                                <span className="category">{claim.category}</span>
                              </td>
                              <td data-label="Merchant" className="merchant-cell">
                                {claim.merchant}
                              </td>
                              <td data-label="Claimed amount" className="claimed-cell">
                                {money(claim.claimed)}
                              </td>
                              <td data-label="Receipt amount">{money(claim.receipt?.total)}</td>
                              <td data-label="Validation status">
                                <Status value={validation.status} />
                              </td>
                              <td data-label="Review status">
                                <Status value={status} />
                              </td>
                              <td data-label="Action">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="review-button"
                                  aria-label={`Review ${claim.id}`}
                                  onClick={(event) => openClaim(claim.id, event.currentTarget)}
                                >
                                  Review <ArrowRight size={13} />
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="empty queue-empty">
                      <FileSearch size={28} />
                      <strong>No matching claims</strong>
                      <p>Try a different search or clear your filters.</p>
                      <Button variant="outline" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    </div>
                  )}
                  <div className="queue-footer" aria-live="polite">
                    Showing {filtered.length} of {rows.length} claims
                  </div>
                </section>
              </>
            ) : (
              <section className="panel history-panel" aria-label="Review decisions">
                {entries.length === 0 ? (
                  <div className="empty history-empty">
                    <History size={30} />
                    <strong>No decisions yet</strong>
                    <p>Decisions appear here once you review a claim.</p>
                    <Button onClick={() => setView("claims")}>
                      Open review queue <ArrowRight size={15} />
                    </Button>
                  </div>
                ) : (
                  <ul className="history-list">
                    {entries.map((entry) => (
                      <li key={entry.id}>
                        <div className="tile tile-blue">
                          <ClipboardList size={17} />
                        </div>
                        <div className="history-info">
                          <h2>{entry.action}</h2>
                          <div>
                            {entry.reviewer} · {dateTime(entry.timestamp)}
                            {entry.matchId && ` · Match ${entry.matchId}`}
                          </div>
                          {entry.note && <p>{entry.note}</p>}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(event) => openClaim(entry.claimId, event.currentTarget)}
                        >
                          {entry.claimId} <ArrowRight size={13} />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
        <footer className="app-footer">
          <span>
            <CircleHelp size={14} />{" "}
            {demo
              ? "Demo · Sample decisions stay in this browser. New submissions last until refresh."
              : "Approval means ready for reimbursement recording."}
          </span>
          <span>ClaimDesk</span>
        </footer>
      </main>
      {active && (
        <ClaimReview
          mine={!demo && active.claim.owner === me.id}
          key={active.claim.id}
          claim={active.claim}
          matches={claims.filter((claim) => active.validation.matches.includes(claim.id))}
          validation={active.validation}
          status={active.status}
          history={entries.filter((entry) => entry.claimId === active.claim.id)}
          notice={notice}
          onClose={closeClaim}
          onSave={record}
        />
      )}
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent
          className="reset-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus.current?.focus();
          }}
        >
          <DialogTitle>Reset demo data?</DialogTitle>
          <DialogDescription>
            This clears all saved decisions and restores the original review queue.
          </DialogDescription>
          {resetError && (
            <p className="error-text" role="alert">
              {resetError}
            </p>
          )}
          <div className="decision-buttons">
            <Button variant="outline" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={reset}>
              Reset demo data
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {!active && (
        <div className="toast-region" role="status" aria-live="polite">
          {notice && (
            <div className="toast">
              <CircleCheck size={19} />
              {notice}
            </div>
          )}
        </div>
      )}
    </>
  );
}
