"use client";

import { useEffect, useRef, useState } from "react";
import { Workspace } from "./workspace";
import { claims } from "@/lib/sample-data";
import { decisionsToStatus, reviewer, saveDecision } from "@/lib/review";
import type { Portal, Send } from "@/lib/portal";
import type { Claim, Decision, ReviewAction } from "@/lib/types";
import { blankReceipt, type DocumentRecord } from "@/lib/document";
import { validateClaim, verifiedTotal } from "@/lib/validation";

const initial: Portal = {
  me: { id: "demo", role: "reviewer", display_name: reviewer, email: "" },
  organization: "Local demo",
  revision: 0,
  claims: [],
  entries: [],
  analysis: false,
  categories: [...new Set(claims.map((c) => c.category))].sort(),
  members: [],
};

export function Demo({ setup = false }: { setup?: boolean }) {
  const [portal, setPortal] = useState(initial);
  const files = useRef(new Map<string, DocumentRecord>());
  function clear() {
    for (const doc of files.current.values()) URL.revokeObjectURL(doc.url);
    files.current.clear();
  }
  useEffect(() => clear, []);
  async function upload(file: File) {
    const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
    const doc = {
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      fields: blankReceipt(),
      hash,
      url: URL.createObjectURL(file),
      original: null,
      verified: false,
    };
    files.current.set(doc.id, doc);
    return doc;
  }
  const send: Send = async <T,>(command: string, payload?: object) => {
    if (command === "discard") {
      const { id } = payload as { id: string };
      const doc = files.current.get(id);
      if (doc) URL.revokeObjectURL(doc.url);
      files.current.delete(id);
    } else if (command === "submit") {
      const data = payload as { id?: string; response: string; documents: DocumentRecord[] } & Claim;
      const docs = data.documents.map((d) => ({ ...files.current.get(d.id)!, ...d }));
      const id = data.id ?? "DEMO-" + (portal.claims.length + 1);
      const timestamp = new Date().toISOString();
      const version = (portal.claims.find((c) => c.id === id)?.version ?? 0) + 1;
      const claim: Claim = {
        ...data,
        id,
        version,
        owner: "demo",
        organizationId: "demo",
        status: "Needs Review",
        volunteer: reviewer,
        submitted: timestamp,
        documents: docs,
        receipt: docs.length
          ? {
              number: docs.map((d) => d.fields.receipt_number ?? "—").join(", "),
              date: docs[0].fields.transaction_date,
              items: [],
              total: verifiedTotal(docs),
            }
          : null,
      };
      const entry: Decision = {
        id: crypto.randomUUID(),
        claimId: id,
        reviewer,
        action: data.id ? "Resubmitted" : "Submitted",
        timestamp,
        note: data.response,
        version,
      };
      setPortal({
        ...portal,
        claims: [claim, ...portal.claims.filter((c) => c.id !== id)],
        entries: [entry, ...portal.entries],
      });
    } else if (command === "review") {
      const { id, action, note, match } = payload as {
        id: string;
        action: ReviewAction;
        note: string;
        match?: string;
      };
      const claim = portal.claims.find((c) => c.id === id)!;
      const entries = saveDecision(
        portal.entries,
        id,
        action,
        validateClaim(claim, portal.claims, portal.entries),
        note,
        match,
      );
      entries[0].version = claim.version;
      entries[0].matchVersion = portal.claims.find((c) => c.id === match)?.version;
      setPortal({
        ...portal,
        entries,
        claims: portal.claims.map((c) =>
          c.id === id ? { ...c, status: decisionsToStatus[action] ?? c.status } : c,
        ),
      });
    } else throw new Error("This action requires a connected account.");
    return { saved: true } as T;
  };
  return (
    <>
      {setup && (
        <div className="demo-bar">
          Demo workspace · Organization sign-in needs the server’s Supabase configuration.
        </div>
      )}
      <Workspace
        portal={portal}
        send={send}
        refresh={async () => {}}
        localUpload={upload}
        resetDemo={() => {
          clear();
          setPortal(initial);
        }}
      />
    </>
  );
}
