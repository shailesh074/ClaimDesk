import { z } from "zod";

export const maxDocuments = 5;
export const maxBytes = 10 * 1024 * 1024;
const formats: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};
export function verifyMetadata(file: { name: string; type: string; size: number }) {
  const extension = file.name.toLowerCase().match(/\.([a-z]+)$/)?.[1];
  if (!extension || !Object.hasOwn(formats, extension) || formats[extension] !== file.type)
    throw new Error("Choose a JPG, PNG, WEBP or PDF with a matching file extension.");
  if (!file.size || file.size > maxBytes) throw new Error("Choose a non-empty file up to 10 MB.");
  return extension;
}

export function verifyContent(bytes: Uint8Array, type: string) {
  const starts = (...prefix: number[]) => prefix.every((value, index) => bytes[index] === value);
  const header = String.fromCharCode(...bytes.slice(0, 12));
  const valid =
    (type === "image/jpeg" && starts(255, 216, 255)) ||
    (type === "image/png" && starts(137, 80, 78, 71, 13, 10, 26, 10)) ||
    (type === "image/webp" && header.startsWith("RIFF") && header.endsWith("WEBP")) ||
    (type === "application/pdf" && header.startsWith("%PDF-"));
  if (!valid) throw new Error("File content does not match its declared type.");
}

const amount = z.number().min(0).max(999999999).nullable();
const label = z.string().trim().min(1).max(500).nullable();
const score = z.number().min(0).max(1);
export const itemSchema = z.strictObject({
  description: label,
  quantity: amount,
  unit_price: amount,
  total: amount,
});
export const documentSchema = z.strictObject({
  merchant: label,
  address: label,
  transaction_date: z.iso.date().nullable(),
  transaction_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  receipt_number: label,
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable(),
  subtotal: amount,
  tax: amount,
  service_charge: amount,
  total: amount,
  line_items: z.array(itemSchema).max(150),
  notes: label,
});
export type ReceiptFields = z.infer<typeof documentSchema>;
export type Field = keyof ReceiptFields;
export const fieldLabels: Record<Field, string> = {
  merchant: "Merchant",
  address: "Address",
  transaction_date: "Receipt date",
  transaction_time: "Time",
  receipt_number: "Receipt number",
  currency: "Currency (ISO code)",
  subtotal: "Subtotal",
  tax: "Tax",
  service_charge: "Tip or service charge",
  total: "Receipt total",
  line_items: "Purchased items",
  notes: "Notes",
};
const scores = Object.fromEntries(Object.keys(fieldLabels).map((key) => [key, score])) as Record<
  Field,
  typeof score
>;
export const extractionSchema = z.strictObject({
  fields: documentSchema,
  confidence: z.strictObject(scores),
  overall: score,
  missing: z.array(z.string().max(100)).max(40),
  warnings: z.array(z.string().max(500)).max(20),
  multiple_currencies: z.boolean(),
});
export type Extraction = z.infer<typeof extractionSchema>;
export function parseExtraction(text: string) {
  const parsed = extractionSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error("Receipt analysis returned invalid fields.");
  const { fields } = parsed.data;
  if (!fields.merchant && !fields.transaction_date && !fields.receipt_number && fields.total === null)
    throw new Error("No readable receipt details were found.");
  return parsed.data;
}

export function blankReceipt(): ReceiptFields {
  return {
    merchant: null,
    address: null,
    transaction_date: null,
    transaction_time: null,
    receipt_number: null,
    currency: null,
    subtotal: null,
    tax: null,
    service_charge: null,
    total: null,
    line_items: [],
    notes: null,
  };
}

export type DocumentRecord = {
  id: string;
  name: string;
  type: string;
  hash: string;
  fields: ReceiptFields;
  original: Extraction | null;
  verified: boolean;
  url: string;
};
