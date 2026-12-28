import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { z } from "zod";
import { blankReceipt, documentSchema, maxDocuments, verifyContent, verifyMetadata } from "@/lib/document";
import {
  bucket,
  download,
  InputError,
  membership,
  snapshot,
  toDocument,
  type Context,
} from "@/lib/server/database";
import { extractReceipt } from "@/lib/server/extract";
import { validateClaim } from "@/lib/validation";
import { requiresNote } from "@/lib/review";

const text = z.string().trim().min(1);
const claimId = z.string().regex(/^CLM-\d+$/);
const upload = z.object({ name: text.max(200), type: text, size: z.number().int().positive() });
const submit = z.object({
  id: claimId.optional(),
  category: text.max(80),
  merchant: text.max(200),
  description: text.max(2000),
  expenseDate: z.iso.date(),
  claimed: z
    .number()
    .positive()
    .max(999999999)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001),
  documents: z
    .array(z.object({ id: z.uuid(), fields: documentSchema, verified: z.literal(true) }))
    .max(maxDocuments),
  response: z.string().trim().max(2000),
  confirmed: z.literal(true),
});
const decision = z.object({
  id: claimId,
  action: z.enum([
    "Approve Claim",
    "Reject Claim",
    "Request Information",
    "Confirm Duplicate",
    "Not a Duplicate",
    "Reviewer note",
  ]),
  note: z.string().trim().max(2000),
  match: claimId.optional(),
});
const admin = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("Assign role"),
    member: z.uuid(),
    role: z.enum(["claimant", "reviewer", "admin"]),
  }),
  z.object({ op: z.literal("Add category"), category: text.max(80) }),
  z.object({ op: z.literal("Remove category"), category: text.max(80) }),
  z.object({ op: z.literal("Rotate invitation") }),
]);
type Payload = Record<string, unknown>;

async function receiptCommand(ctx: Context, command: string, body: Payload) {
  const { db, user, org } = ctx;
  const storage = db.storage.from(bucket);
  if (command === "discard") {
    const id = z.uuid().parse(body.id);
    const { data, error } = await db
      .from("cd_documents")
      .delete()
      .eq("org_id", org)
      .eq("owner_id", user.id)
      .eq("id", id)
      .is("claim_id", null)
      .select()
      .maybeSingle();
    if (error) throw error;
    if (data) {
      const removal = await storage.remove([data.path]);
      if (removal.error) {
        await db.from("cd_documents").insert(data);
        throw new InputError("Could not remove this upload. Try again.");
      }
    }
    return { removed: true };
  }
  if (command === "analyze") {
    const doc = await download(ctx, z.uuid().parse(body.id), true);
    if (doc.original) return doc.original;
    if (doc.claim_id) throw new InputError("Analyze a new upload before submitting.");
    if (!process.env.GOOGLE_AI_API_KEY)
      throw new InputError("Analysis is unavailable. Enter the details manually.");
    const { data: blob } = await storage.download(doc.path);
    if (!blob) throw new InputError("Could not read the original receipt.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== doc.sha256)
      throw new InputError("Receipt content has changed. Upload it again.");
    try {
      const { model, extraction } = await extractReceipt(bytes, doc.mime);
      const { error } = await db
        .from("cd_documents")
        .update({ original: extraction, model })
        .eq("id", doc.id)
        .eq("owner_id", user.id)
        .is("claim_id", null)
        .is("original", null)
        .select("id")
        .single();
      if (error) throw error;
      return extraction;
    } catch {
      throw new InputError(
        "Analysis failed or the receipt was unreadable. Check the file or enter details manually.",
      );
    }
  }
  const meta = upload.parse(body);
  let extension: string;
  try {
    extension = verifyMetadata(meta);
  } catch {
    throw new InputError("Invalid file type or size.");
  }
  const id = command === "upload" ? randomUUID() : z.uuid().parse(body.id);
  const path = `${org}/${user.id}/${id}.${extension}`;
  if (command === "upload") {
    const { data, error } = await storage.createSignedUploadUrl(path, { upsert: false });
    if (error) throw error;
    return { id, url: data.signedUrl };
  }
  const { data: blob } = await storage.download(path);
  if (!blob || blob.size !== meta.size || blob.type.split(";")[0] !== meta.type)
    throw new InputError("Upload incomplete or file type changed.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  try {
    verifyContent(bytes, meta.type);
  } catch {
    throw new InputError("Invalid document signature.");
  }
  const hash = createHash("sha256").update(bytes).digest("hex");
  const { data, error } = await db
    .from("cd_documents")
    .insert({ id, owner_id: user.id, org_id: org, path, filename: meta.name, mime: meta.type, sha256: hash })
    .select()
    .single();
  if (error) throw error;
  return toDocument(data, blankReceipt(), false);
}

async function change(ctx: Context, command: string, body: Payload) {
  const { db, user, role } = ctx;
  const expected = z.number().int().parse(body.revision);
  let op: string;
  let payload: Payload;
  if (command === "submit") {
    const { id, response, ...details } = submit.parse(body);
    if (id && !response) throw new InputError("Please respond to the reviewer.");
    if (new Set(details.documents.map((doc) => doc.id)).size !== details.documents.length)
      throw new InputError("Duplicate document reference.");
    const files = await Promise.all(details.documents.map(doc => download(ctx, doc.id, true)));
    if (new Set(files.map(file => file.sha256)).size !== files.length)
      throw new InputError("The same receipt file is attached more than once.");
    op = "Submit";
    payload = { id, note: response, details };
  } else if (command === "review" && role !== "claimant") {
    const { id, action, note, match } = decision.parse(body);
    const portal = await snapshot(ctx);
    const claim = portal.claims.find((item) => item.id === id);
    if (!claim || claim.owner === user.id)
      throw new InputError("Another reviewer must handle your own claim.");
    const validation = validateClaim(claim, portal.claims, portal.entries);
    if ((action === "Reviewer note" || requiresNote(action, validation)) && !note)
      throw new InputError("A note is required.");
    const pair = action === "Confirm Duplicate" || action === "Not a Duplicate";
    if (pair && (!match || !validation.matches.includes(match)))
      throw new InputError("Select a current duplicate match.");
    op = action;
    payload = { id, note, match: pair ? match : undefined };
  } else if (command === "admin" && role === "admin") {
    const parsed = admin.parse(body);
    op = parsed.op;
    payload = parsed;
  } else throw new InputError("This action is unavailable for your role.");
  const { error } = await db.rpc("cd_change", { uid: user.id, expected, op, payload });
  if (error)
    throw new InputError(
      error.message.includes("stale workspace")
        ? "The workspace changed. Refresh the queue before saving."
        : "Unable to save this change. Check your role and the current claim status.",
    );
  return { saved: true };
}

export async function run(db: SupabaseClient, user: User, command: string, body: Payload) {
  if (command === "enroll") {
    const { person, code, name } = z
      .object({ person: text.max(100), code: z.uuid().optional(), name: text.max(120).optional() })
      .parse(body);
    if (!name && !code) throw new InputError("Enter an organization name or invitation code.");
    const { error } = await db.rpc("cd_enroll", {
      uid: user.id,
      email_address: user.email,
      person,
      code: code ?? null,
      org_name: name ?? null,
    });
    if (error)
      throw new InputError("Could not join the organization. Verify the invitation or refresh your session.");
    return { joined: true };
  }
  const ctx = await membership(db, user);
  if (!ctx) {
    if (command === "load") return { state: "onboard" };
    throw new InputError("Join an organization to continue.");
  }
  if (command === "preview") {
    const file = await download(ctx, z.uuid().parse(body.id), false);
    const { data, error } = await db.storage.from(bucket).createSignedUrl(file.path, 120);
    if (error) throw error;
    return { url: data.signedUrl };
  }
  if (command === "load") return { state: "ready", portal: await snapshot(ctx) };
  if (["upload", "register", "analyze", "discard"].includes(command))
    return receiptCommand(ctx, command, body);
  return change(ctx, command, body);
}
