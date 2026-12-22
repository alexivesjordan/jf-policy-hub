"use client";

import { useState } from "react";

export type CustomerTradeRow = {
  cin7CustomerId: string;
  customerName: string;
  vatNumber: string;
  eoriNumber: string;
};

export function CustomerTradeDetails({ initial, canEdit }: { initial: CustomerTradeRow[]; canEdit: boolean }) {
  const [rows, setRows] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  function patch(id: string, field: "vatNumber" | "eoriNumber", value: string) {
    setRows((current) => current.map((row) => row.cin7CustomerId === id ? { ...row, [field]: value } : row));
  }

  async function save(row: CustomerTradeRow) {
    setSaving(row.cin7CustomerId);
    setError("");
    try {
      const res = await fetch("/api/logistics/customer-details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cin7CustomerId: row.cin7CustomerId,
          vatNumber: row.vatNumber,
          eoriNumber: row.eoriNumber,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : "That customer could not be saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That customer could not be saved.");
    } finally {
      setSaving(null);
    }
  }

  if (!rows.length) return <p>None</p>;

  return (
    <div className="space-y-3">
      {error ? <p role="alert" className="font-semibold">{error}</p> : null}
      <div className="overflow-x-auto rounded-3xl border border-line bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-grey">
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">VAT</th>
              <th className="px-4 py-3 font-medium">EORI</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.cin7CustomerId} className="hover-row border-b border-line last:border-0">
                <td className="px-4 py-4 font-semibold">{row.customerName}</td>
                <td className="px-4 py-4">
                  <input
                    aria-label={`${row.customerName} VAT`}
                    className="h-11 w-full rounded-2xl border border-line bg-field px-3"
                    value={row.vatNumber}
                    readOnly={!canEdit}
                    maxLength={80}
                    onChange={(event) => patch(row.cin7CustomerId, "vatNumber", event.currentTarget.value)}
                  />
                </td>
                <td className="px-4 py-4">
                  <input
                    aria-label={`${row.customerName} EORI`}
                    className="h-11 w-full rounded-2xl border border-line bg-field px-3"
                    value={row.eoriNumber}
                    readOnly={!canEdit}
                    maxLength={80}
                    onChange={(event) => patch(row.cin7CustomerId, "eoriNumber", event.currentTarget.value)}
                  />
                </td>
                <td className="px-4 py-4">
                  {canEdit ? (
                    <button
                      type="button"
                      className="hover-chip inline-flex h-11 items-center rounded-full border border-line px-4 text-sm font-semibold disabled:opacity-50"
                      disabled={saving !== null}
                      onClick={() => void save(row)}
                    >
                      {saving === row.cin7CustomerId ? "Saving…" : "Save"}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
