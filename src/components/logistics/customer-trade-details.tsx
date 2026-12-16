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
      <div className="overflow-x-auto rounded-3xl border border-line">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="p-3">Customer</th>
              <th className="p-3">VAT</th>
              <th className="p-3">EORI</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.cin7CustomerId} className="hover-row border-b border-line">
                <td className="p-3 font-semibold">{row.customerName}</td>
                <td className="p-3">
                  <input
                    aria-label={`${row.customerName} VAT`}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2"
                    value={row.vatNumber}
                    readOnly={!canEdit}
                    maxLength={80}
                    onChange={(event) => patch(row.cin7CustomerId, "vatNumber", event.currentTarget.value)}
                  />
                </td>
                <td className="p-3">
                  <input
                    aria-label={`${row.customerName} EORI`}
                    className="w-full rounded-xl border border-line bg-paper px-3 py-2"
                    value={row.eoriNumber}
                    readOnly={!canEdit}
                    maxLength={80}
                    onChange={(event) => patch(row.cin7CustomerId, "eoriNumber", event.currentTarget.value)}
                  />
                </td>
                <td className="p-3">
                  {canEdit ? (
                    <button
                      type="button"
                      className="hover-chip rounded-xl border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50"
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
