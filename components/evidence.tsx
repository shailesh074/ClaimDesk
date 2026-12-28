"use client";

import { useState } from "react";
import Image from "next/image";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { confidenceThreshold } from "@/lib/validation";
import { fieldLabels, type DocumentRecord, type Field, type ReceiptFields } from "@/lib/document";
import { date } from "@/lib/format";

const fields = Object.keys(fieldLabels) as Field[];
const numeric = new Set(["subtotal", "tax", "service_charge", "total"]);
const percent = (score: number) => Math.round(score * 100) + "%";
const itemLabels = {
  description: "Item",
  quantity: "Quantity",
  unit_price: "Unit price",
  total: "Item total",
};
type Item = ReceiptFields["line_items"][number];

export function Original({ doc }: { doc: DocumentRecord }) {
  return (
    <div className="original">
      <a href={doc.url} target="_blank" rel="noopener noreferrer">
        {doc.name} <ExternalLink size={13} />
      </a>
      {doc.type === "application/pdf" ? (
        <iframe src={doc.url} title={doc.name} />
      ) : (
        <Image unoptimized width={800} height={1000} style={{ height: "auto" }} src={doc.url} alt={doc.name} />
      )}
    </div>
  );
}

export function Evidence({ doc, onEdit }: { doc: DocumentRecord; onEdit?: (fields: ReceiptFields) => void }) {
  const { original, fields: values } = doc;
  const update = (key: Field, value: unknown) => onEdit?.({ ...values, [key]: value });
  function itemTable(items: Item[], editable: boolean) {
    return (
      <div className="item-list">
        {items.map((item, i) => (
          <div className="item-row" key={i}>
            {(Object.keys(itemLabels) as (keyof Item)[]).map((key) => (
              <label key={key}>
                {itemLabels[key]}
                {editable ? (
                  <input
                    type={key === "description" ? "text" : "number"}
                    min="0"
                    step="any"
                    value={item[key] ?? ""}
                    onChange={(e) =>
                      update(
                        "line_items",
                        items.map((v, j) =>
                          i === j
                            ? {
                                ...v,
                                [key]:
                                  e.target.value === ""
                                    ? null
                                    : key === "description"
                                      ? e.target.value
                                      : Number(e.target.value),
                              }
                            : v,
                        ),
                      )
                    }
                  />
                ) : (
                  <b>{item[key] ?? "—"}</b>
                )}
              </label>
            ))}
            {editable && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove item"
                onClick={() =>
                  update(
                    "line_items",
                    items.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 size={14} />
              </Button>
            )}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="evidence">
      {original ? (
        <div className="analysis-summary">
          <strong>AI extraction · {percent(original.overall)} confidence</strong>
          {original.missing.length > 0 && <p>Unreadable or missing — {original.missing.join(", ")}</p>}
          {original.multiple_currencies && (
            <p>Multiple currencies detected. Amount verification is unavailable.</p>
          )}
          {original.warnings.map((warning, i) => (
            <p key={i}>{warning}</p>
          ))}
        </div>
      ) : (
        <p className="subtle">Manual receipt details</p>
      )}
      <div className="field-grid">
        {fields
          .filter((key) => key !== "line_items")
          .map((key) => {
            const type = numeric.has(key)
              ? "number"
              : key === "transaction_date"
                ? "date"
                : key === "transaction_time"
                  ? "time"
                  : "text";
            const value = values[key];
            const score = original?.confidence[key];
            const previous = original?.fields[key];
            return (
              <label key={key}>
                <span>
                  {fieldLabels[key]}{" "}
                  {score !== undefined && (
                    <small className={score < confidenceThreshold ? "missing" : ""}>{percent(score)}</small>
                  )}
                </span>
                {onEdit ? (
                  <input
                    type={type}
                    step={type === "number" ? "any" : undefined}
                    min={type === "number" ? 0 : undefined}
                    value={value ?? ""}
                    placeholder={key === "currency" ? "INR" : "Unknown"}
                    onChange={(e) =>
                      update(
                        key,
                        !e.target.value
                          ? null
                          : type === "number"
                            ? Number(e.target.value)
                            : key === "currency"
                              ? e.target.value.toUpperCase()
                              : e.target.value,
                      )
                    }
                  />
                ) : (
                  <b>{value === null ? "—" : key === "transaction_date" ? date(String(value)) : value}</b>
                )}
                {original && previous !== value && (
                  <small className="missing">Extracted · {previous ?? "unreadable"}</small>
                )}
              </label>
            );
          })}
      </div>
      <h4>Purchased items {original && "· " + percent(original.confidence.line_items)}</h4>
      {itemTable(values.line_items, !!onEdit)}
      {!values.line_items.length && <p className="subtle">No items entered</p>}
      {onEdit && (
        <Button
          variant="outline"
          size="sm"
          type="button"
          onClick={() =>
            update("line_items", [
              ...values.line_items,
              { description: null, quantity: null, unit_price: null, total: null },
            ])
          }
        >
          <Plus size={14} /> Add item
        </Button>
      )}
      {original && JSON.stringify(original.fields.line_items) !== JSON.stringify(values.line_items) && (
        <details>
          <summary>Original extracted items</summary>
          {itemTable(original.fields.line_items, false)}
        </details>
      )}
    </div>
  );
}

export function DocumentViewer({ documents }: { documents: DocumentRecord[] }) {
  const [index, setIndex] = useState(0);
  const doc = documents[index] ?? documents[0];
  if (!doc) return <p className="subtle">No receipt attached</p>;
  return (
    <div className="viewer">
      {documents.length > 1 && (
        <select aria-label="Select receipt" value={index} onChange={(e) => setIndex(Number(e.target.value))}>
          {documents.map((d, i) => (
            <option value={i} key={d.id}>
              {i + 1} · {d.name}
            </option>
          ))}
        </select>
      )}
      <Original doc={doc} />
      <details>
        <summary>
          Receipt details · {doc.original ? percent(doc.original.overall) + " confidence" : "Manual entry"}
        </summary>
        <Evidence doc={doc} />
      </details>
    </div>
  );
}
