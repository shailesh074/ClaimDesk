import "server-only";

import { type SupabaseClient, type User } from "@supabase/supabase-js";
import type { Claim, Decision } from "../types";
import type { Member, Portal, Role } from "../portal";
import type { DocumentRecord, Extraction, ReceiptFields } from "../document";
import { verifiedTotal } from "../validation";

export const bucket = "claimdesk-receipts";
export class InputError extends Error {}
type Database = SupabaseClient;
export type Context = { db: Database; user: User; org: string; role: Role };
export async function membership(db: Database, user: User): Promise<Context | null> {
  const { data, error } = await db
    .from("cd_members")
    .select("org_id,role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  return data ? { db, user, org: data.org_id, role: data.role } : null;
}

export type StoredFile = {
  id: string;
  filename: string;
  mime: string;
  sha256: string;
  original: Extraction | null;
  path: string;
  claim_id: string | null;
};
export function toDocument(file: StoredFile, fields: ReceiptFields, verified: boolean): DocumentRecord {
  return {
    id: file.id,
    name: file.filename,
    type: file.mime,
    hash: file.sha256,
    original: file.original,
    fields,
    verified,
    url: "/api/receipt/" + file.id,
  };
}

export async function download(context: Context, id: string, ownerOnly: boolean) {
  const { db, org, role, user } = context;
  const { data, error } = await db
    .from("cd_documents")
    .select("*")
    .eq("org_id", org)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data || (data.owner_id !== user.id && (ownerOnly || role === "claimant" || !data.claim_id)))
    throw new InputError("Receipt unavailable.");
  return data as StoredFile;
}

// Fetch every page so a PostgREST row limit cannot silently hide earlier duplicate evidence.
async function pages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const results: T[] = [];
  while (true) {
    const { data, error } = await read(results.length, results.length + 499);
    if (error || !data) throw error;
    results.push(...data);
    if (data.length === 0 || data.length < 500) return results;
  }
}

export async function snapshot(context: Context): Promise<Portal> {
  const { db, org, user, role } = context;
  const admin = role === "admin";
  const personal = role === "claimant";
  const { data: team, error } = await db.from("cd_organizations").select("*").eq("id", org).single();
  if (error) throw error;
  const roster = await pages((from, to) =>
    db
      .from("cd_members")
      .select("user_id,role,profiles!inner(display_name,email)")
      .eq("org_id", org)
      .order("user_id")
      .range(from, to),
  );
  const members: Member[] = roster.map((row) => ({
    id: row.user_id,
    role: row.role,
    ...(row.profiles as unknown as { display_name: string; email: string }),
  }));
  const me = members.find((member) => member.id === user.id);
  if (!me || me.role !== role) throw new InputError("Your membership changed. Reload the page.");
  const names = new Map(members.map((member) => [member.id, member.display_name]));
  const records = await pages((from, to) => {
    let query = db.from("cd_claims").select("*").eq("org_id", org);
    if (personal) query = query.eq("owner_id", user.id);
    return query.order("submitted_at", { ascending: false }).order("id").range(from, to);
  });
  const files = await pages((from, to) => {
    let query = db.from("cd_documents").select("*").eq("org_id", org).not("claim_id", "is", null);
    if (personal) query = query.eq("owner_id", user.id);
    return query.order("id").range(from, to);
  });
  const byId = new Map(files.map((file) => [file.id, file as StoredFile]));
  const claims: Claim[] = records.map((row) => {
    const { merchant, category, claimed, description, expenseDate } = row.details;
    const documents: DocumentRecord[] = row.details.documents.map(
      (doc: { id: string; fields: ReceiptFields }) => {
        const file = byId.get(doc.id);
        if (!file || file.claim_id !== row.id)
          throw new InputError("Receipt records changed. Reload the page.");
        return toDocument(file, doc.fields, true);
      },
    );
    return {
      id: row.id,
      organizationId: org,
      owner: row.owner_id,
      volunteer: names.get(row.owner_id) ?? "",
      merchant,
      category,
      claimed,
      description,
      expenseDate,
      submitted: row.submitted_at,
      status: row.status,
      version: row.version,
      documents,
      receipt: documents.length
        ? {
            number: documents.map((d) => d.fields.receipt_number || "—").join(", "),
            date: documents[0].fields.transaction_date,
            total: verifiedTotal(documents),
            items: [],
          }
        : null,
    };
  });
  const events = await pages((from, to) => {
    let query = db
      .from("cd_events")
      .select(
        "id,actor,action,note,claim_id,match_id,version,match_version,created_at,cd_claims!cd_events_org_id_claim_id_fkey(owner_id)",
      )
      .eq("org_id", org);
    if (personal)
      query = db
        .from("cd_events")
        .select(
          "id,actor,action,note,claim_id,match_id,version,match_version,created_at,cd_claims!cd_events_org_id_claim_id_fkey!inner(owner_id)",
        )
        .eq("org_id", org)
        .eq("cd_claims.owner_id", user.id);
    if (!admin) query = query.not("claim_id", "is", null);
    return query.order("id", { ascending: false }).range(from, to);
  });
  const entries: Decision[] = events.map((row) => ({
    id: String(row.id),
    claimId: row.claim_id ?? "",
    action: row.action,
    reviewer: names.get(row.actor) ?? "Member",
    timestamp: row.created_at,
    note: row.note,
    matchId: personal ? undefined : (row.match_id ?? undefined),
    version: row.version,
    matchVersion: row.match_version,
  }));
  return {
    me,
    organization: team.name,
    revision: team.revision,
    invite: admin ? team.invite : undefined,
    categories: team.categories,
    members: admin ? members : [],
    claims,
    entries,
    analysis: !!process.env.GOOGLE_AI_API_KEY,
  };
}
