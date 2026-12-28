"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeft, FileUp, ScanText, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { Evidence, Original } from "./evidence";
import {
  documentSchema,
  maxDocuments,
  verifyContent,
  verifyMetadata,
  type DocumentRecord,
  type Extraction,
} from "@/lib/document";
import type { Claim } from "@/lib/types";
import type { Draft, Portal, Send } from "@/lib/portal";
import { money } from "@/lib/format";
import { verifiedTotal } from "@/lib/validation";

function putFile(url: string, file: File, progress: (percentage: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.timeout = 120000;
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((100 * e.loaded) / e.total));
    };
    const failed = () => reject(new Error("Upload failed. Check your connection and try again."));
    xhr.onerror = xhr.ontimeout = failed;
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : failed());
    xhr.send(file);
  });
}

export function Submit({
  portal,
  existing,
  send,
  close,
  done,
  localUpload,
  refresh,
}: {
  refresh: () => Promise<void>;
  portal: Portal;
  existing?: Claim;
  send: Send;
  close: () => void;
  done: () => void;
  localUpload?: (file: File) => Promise<DocumentRecord>;
}) {
  const [draft, setDraft] = useState<Draft>(() => ({
    id: existing?.id,
    merchant: existing?.merchant ?? "",
    description: existing?.description ?? "",
    category: existing?.category ?? "",
    expenseDate: existing?.expenseDate ?? "",
    claimed: existing?.claimed ?? null,
    documents: existing?.documents ?? [],
    response: "",
  }));
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [accepted, setAccepted] = useState(false);
  const docs = draft.documents;
  const total = verifiedTotal(docs);
  const request = portal.entries.find(
    (entry) => entry.claimId === existing?.id && entry.action === "Request Information",
  );
  function change(patch: Partial<Draft>) {
    setConfirmed(false);
    setDraft((current) => ({ ...current, ...patch }));
  }
  function amend(id: string, patch: Partial<DocumentRecord>) {
    change({ documents: docs.map((item) => (item.id === id ? { ...item, ...patch } : item)) });
  }
  async function run(label: string, task: () => Promise<void>) {
    setBusy(label);
    setError("");
    setMessage("");
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy("");
      setProgress(null);
    }
  }
  function upload(files: File[]) {
    void run("Uploading", async () => {
      if (files.length + docs.length > maxDocuments) throw new Error("Attach up to five receipts.");
      const next = [...docs];
      for (const file of files) {
        verifyMetadata(file);
        verifyContent(new Uint8Array(await file.slice(0, 12).arrayBuffer()), file.type);
        setBusy("Uploading " + file.name);
        setProgress(0);
        let doc: DocumentRecord;
        if (localUpload) doc = await localUpload(file);
        else {
          const meta = { name: file.name, type: file.type, size: file.size };
          const ticket = await send<{ id: string; url: string }>("upload", meta);
          await putFile(ticket.url, file, setProgress);
          setBusy("Checking document");
          doc = await send<DocumentRecord>("register", { ...meta, id: ticket.id });
        }
        if (next.some((other) => other.hash === doc.hash)) {
          await send("discard", { id: doc.id });
          throw new Error("This file is already attached.");
        }
        next.push(doc);
        change({ documents: [...next] });
      }
      setMessage("Upload complete. Check each receipt before submitting.");
    });
  }
  function analyze(doc: DocumentRecord) {
    void run("Analyzing " + doc.name, async () => {
      const original = await send<Extraction>("analyze", { id: doc.id });
      amend(doc.id, { original, fields: original.fields, verified: false });
      setMessage("Analysis complete. Check the fields against the original and correct any errors.");
    });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void run("Submitting claim", async () => {
      if (!confirmed || docs.some((doc) => !doc.verified))
        throw new Error("Confirm the claim and each receipt before submitting.");
      if (docs.some((doc) => !documentSchema.safeParse(doc.fields).success))
        throw new Error("Check receipt details and three-letter currency codes.");
      await send("submit", {
        ...draft,
        documents: docs.map(({ id, fields, verified }) => ({ id, fields, verified })),
        confirmed,
      });
      setAccepted(true);
      done();
    });
  }

  return (
    <form className="submission" onSubmit={submit}>
      <Button type="button" variant="ghost" disabled={!!busy} onClick={close}>
        <ArrowLeft size={15} /> My claims
      </Button>
      <fieldset disabled={!!busy || accepted}>
        <section className="panel block-panel">
          <h1>{existing ? "Update " + existing.id : "Submit a claim"}</h1>
          <p className="subtle">
            {portal.me.display_name} · {portal.organization}
          </p>
          {request && (
            <div className="request-box">
              <strong>{request.reviewer} requested information</strong>
              <p>{request.note}</p>
              <label>
                Your response
                <textarea
                  required
                  maxLength={2000}
                  value={draft.response}
                  onChange={(e) => change({ response: e.target.value })}
                />
              </label>
            </div>
          )}
          <div className="field-grid">
            <label>
              Category
              <select required value={draft.category} onChange={(e) => change({ category: e.target.value })}>
                <option value="">Select category</option>
                {portal.categories.map((cat) => (
                  <option key={cat}>{cat}</option>
                ))}
              </select>
            </label>
            <label>
              Merchant
              <input
                required
                maxLength={200}
                value={draft.merchant}
                onChange={(e) => change({ merchant: e.target.value })}
              />
            </label>
            <label>
              Expense date
              <input
                type="date"
                required
                value={draft.expenseDate}
                onChange={(e) => change({ expenseDate: e.target.value })}
              />
            </label>
            <label>
              Claimed amount (INR)
              <input
                type="number"
                required
                min="0.01"
                max="999999999"
                step=".01"
                value={draft.claimed ?? ""}
                onChange={(e) => change({ claimed: e.target.value ? Number(e.target.value) : null })}
              />
            </label>
          </div>
          <label>
            Expense description
            <textarea
              required
              maxLength={2000}
              rows={2}
              value={draft.description}
              onChange={(e) => change({ description: e.target.value })}
            />
          </label>
        </section>
        <section className="panel block-panel">
          <h2>Receipts</h2>
          <p className="subtle">Attach up to five JPG, PNG, WEBP or PDF files, 10 MB each.</p>
          {docs.length < maxDocuments && (
            <label className="file-drop">
              <FileUp size={22} /> Choose receipt files
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  if (files.length) upload(files);
                }}
              />
            </label>
          )}
          {busy && (
            <p role="status">
              {busy}… {progress !== null && <progress value={progress} max="100" />}
            </p>
          )}
          {message && (
            <p role="status" className="inline-notice">
              {message}
            </p>
          )}
          <p className="subtle">
            {portal.analysis
              ? "Analyze Receipt sends the selected file to Google Gemini and fills the receipt fields. You can also enter details manually."
              : "Analysis is unavailable. Enter receipt details manually."}
          </p>
          {docs.map((doc, i) => (
            <article className="attached" key={doc.id}>
              <div className="spread">
                <h3>Receipt {i + 1}</h3>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    void run("Removing upload", async () => {
                      if (!existing?.documents?.some((item) => item.id === doc.id))
                        await send("discard", { id: doc.id });
                      change({ documents: docs.filter((other) => other.id !== doc.id) });
                    })
                  }
                >
                  <Trash2 size={15} /> Remove
                </Button>
              </div>
              <div className="attachment-grid">
                <div>
                  <Original doc={doc} />
                  {!doc.original && portal.analysis && !existing?.documents?.some((d) => d.id === doc.id) && (
                    <Button type="button" variant="outline" onClick={() => analyze(doc)}>
                      <ScanText size={15} /> Analyze Receipt
                    </Button>
                  )}
                </div>
                <Evidence doc={doc} onEdit={(fields) => amend(doc.id, { fields, verified: false })} />
              </div>
              <label className="confirmation">
                <input
                  type="checkbox"
                  required
                  checked={doc.verified}
                  onChange={(e) => amend(doc.id, { verified: e.target.checked })}
                />{" "}
                I checked these details against the original. Unreadable fields are blank.
              </label>
            </article>
          ))}
        </section>
        <section className="panel block-panel">
          <h2>Confirm submission</h2>
          <p>
            Claimed {money(draft.claimed)} · Verified receipts {money(total)}
          </p>
          {!docs.length && (
            <p className="missing">
              Without an attachment, this claim will be flagged for a missing receipt.
            </p>
          )}
          {!!docs.length && total === null && (
            <p className="missing">Amount verification needs confirmed INR totals for every receipt.</p>
          )}
          <label className="confirmation">
            <input
              type="checkbox"
              checked={confirmed}
              required
              onChange={(e) => setConfirmed(e.target.checked)}
            />{" "}
            I confirm this expense and the information provided.
          </label>
          <Button type="submit">{existing ? "Resubmit claim" : "Submit for review"}</Button>
        </section>
      </fieldset>
      {error && (
        <div role="alert" className="error-banner">
          {error}{" "}
          {error.includes("workspace changed") && (
            <Button type="button" variant="outline" onClick={() => void run("Refreshing", refresh)}>
              Refresh without losing edits
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
