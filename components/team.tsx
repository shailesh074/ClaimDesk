"use client";

import { useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { Status } from "./status";
import { Submit } from "./submit";
import { DocumentViewer } from "./evidence";
import { date, dateTime, money } from "@/lib/format";
import type { Portal, Send } from "@/lib/portal";
import type { Claim } from "@/lib/types";
import type { DocumentRecord } from "@/lib/document";

type TeamProps = { portal: Portal; send: Send; refresh: () => Promise<void> };

export function Personal({
  portal,
  send,
  refresh,
  localUpload,
}: TeamProps & { localUpload?: (file: File) => Promise<DocumentRecord> }) {
  const [edit, setEdit] = useState<Claim | null>();
  const [notice, setNotice] = useState("");
  const own = portal.claims.filter((claim) => claim.owner === portal.me.id);
  function begin(claim: Claim | null) {
    setNotice("");
    setEdit(claim);
  }
  if (edit !== undefined)
    return (
      <Submit
        portal={portal}
        refresh={refresh}
        send={send}
        localUpload={localUpload}
        existing={edit ?? undefined}
        close={() => setEdit(undefined)}
        done={() => {
          setNotice(edit ? "Claim resubmitted for review." : "Claim submitted for review.");
          setEdit(undefined);
          void refresh();
        }}
      />
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>My claims</h1>
          <p>
            {localUpload
              ? "Demo submissions last until you refresh. Use sample receipts only."
              : portal.organization}
          </p>
        </div>
        <div className="inline-actions">
          {!localUpload && (
            <Button variant="outline" onClick={() => void refresh()}>
              <RotateCcw size={15} />
              Refresh
            </Button>
          )}
          <Button onClick={() => begin(null)}>
            <Plus size={16} /> New claim
          </Button>
        </div>
      </div>
      {notice && (
        <p className="inline-notice" role="status">
          {notice}
        </p>
      )}
      <div className="metrics">
        {["Pending review", "Needs information", "Approved", "Rejected"].map((name, i) => (
          <article className="metric" key={name}>
            <h2>{name}</h2>
            <div className="metric-number">
              {
                own.filter(
                  (c) =>
                    c.status === ["Needs Review", "Information Requested", "Approved", "Rejected"][i] ||
                    (i === 3 && c.status === "Confirmed Duplicate"),
                ).length
              }
            </div>
          </article>
        ))}
      </div>
      {!own.length && (
        <div className="panel empty history-empty">
          <strong>No claims submitted yet</strong>
          <p>Start a claim to attach receipts and track the review.</p>
        </div>
      )}
      {own.map((claim) => (
        <article className="panel block-panel personal-claim" key={claim.id}>
          <div className="spread">
            <div>
              <h2>
                {claim.merchant} · {money(claim.claimed)}
              </h2>
              <p className="subtle">
                {claim.id} · {claim.category} · {date(claim.expenseDate)}
              </p>
            </div>
            <Status value={claim.status ?? "Needs Review"} />
          </div>
          <p>{claim.description}</p>
          {claim.status === "Approved" && (
            <p className="inline-notice">Approved for reimbursement recording.</p>
          )}
          {portal.entries
            .filter((e) => e.claimId === claim.id)
            .map((e) => (
              <div className="claim-history-entry" key={e.id}>
                <strong>{e.action}</strong>
                <span>
                  {e.reviewer} · {dateTime(e.timestamp)}
                </span>
                {e.note && <p>{e.note}</p>}
              </div>
            ))}
          {!!claim.documents?.length && (
            <details>
              <summary>View receipts ({claim.documents.length})</summary>
              <DocumentViewer documents={claim.documents} />
            </details>
          )}
          {claim.status === "Information Requested" && (
            <Button onClick={() => begin(claim)}>Respond and resubmit</Button>
          )}
        </article>
      ))}
    </>
  );
}

export function Admin({ portal, send, refresh }: TeamProps) {
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(op: string, data: object = {}) {
    setBusy(true);
    setError("");
    try {
      await send("admin", { op, ...data });
      setCategory("");
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy}>
      <div className="page-heading">
        <div>
          <h1>{portal.organization}</h1>
          <p>Organization settings</p>
        </div>
        <Button variant="outline" onClick={() => void refresh()}>
          <RotateCcw size={15} />
          Refresh
        </Button>
      </div>
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      <div className="team-grid">
        <section className="panel block-panel">
          <h2>Members</h2>
          <p className="subtle">Share this code privately. New members join as claimants.</p>
          <div className="spread">
            <code>{portal.invite}</code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (confirm("Replace the invitation code? The current code will expire."))
                  void change("Rotate invitation");
              }}
            >
              Replace code
            </Button>
          </div>
          {portal.members.map((m) => (
            <div className="member spread" key={m.id}>
              <div>
                <strong>{m.display_name}</strong>
                <p className="subtle">{m.email}</p>
              </div>
              <select
                aria-label={"Role for " + m.display_name}
                disabled={m.id === portal.me.id}
                value={m.role}
                onChange={(e) => {
                  const role = e.target.value;
                  if (confirm("Assign " + m.display_name + " the " + role + " role?"))
                    void change("Assign role", { member: m.id, role });
                }}
              >
                {["claimant", "reviewer", "admin"].map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </select>
            </div>
          ))}
        </section>
        <section className="panel block-panel">
          <h2>Expense categories</h2>
          <form
            className="inline-actions"
            onSubmit={(e) => {
              e.preventDefault();
              void change("Add category", { category });
            }}
          >
            <input
              required
              maxLength={80}
              aria-label="New category"
              placeholder="New category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <Button>Add</Button>
          </form>
          {portal.categories.map((cat) => (
            <div key={cat} className="member spread">
              {cat}
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Remove " + cat}
                disabled={portal.categories.length === 1}
                onClick={() => void change("Remove category", { category: cat })}
              >
                <Trash2 size={15} />
              </Button>
            </div>
          ))}
        </section>
      </div>
      <section className="panel block-panel">
        <h2>Activity history</h2>
        {portal.entries.map((e) => (
          <div key={e.id} className="claim-history-entry">
            <strong>
              {e.action} {e.claimId}
            </strong>
            <span>
              {e.reviewer} · {dateTime(e.timestamp)}
            </span>
            {e.note && <p>{e.note}</p>}
          </div>
        ))}
      </section>
    </fieldset>
  );
}
