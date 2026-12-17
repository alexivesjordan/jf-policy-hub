"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";

export type DirectoryRow = {
  id: string;
  href: string;
  cells: { label: string; value: string; badge?: boolean }[];
};

export function Directory({
  rows,
  noun,
  singular,
  empty,
}: {
  rows: DirectoryRow[];
  noun: string;
  singular?: string;
  empty: string;
}) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(20);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => row.cells.some((cell) => cell.value.toLowerCase().includes(needle)));
  }, [query, rows]);
  const visible = filtered.slice(0, size);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" aria-hidden="true" />
          <input
            value={query}
            placeholder="Search"
            className="h-11 w-full rounded-full border border-line bg-field pr-3 pl-9 text-sm"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <p className="ml-auto text-sm text-grey">{filtered.length} {filtered.length === 1 ? (singular ?? noun) : noun}</p>
        <label className="text-sm">
          <span className="sr-only">Per page</span>
          <select className="hover-surface h-11 rounded-full border border-line bg-card px-3" value={size} onChange={(event) => setSize(Number(event.target.value))}>
            {[20, 50, 100].map((option) => <option key={option} value={option}>{option} / page</option>)}
          </select>
        </label>
      </div>
      {visible.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-line bg-card px-5 py-8 font-display text-xl">{empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-line bg-card">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-grey">
                {rows[0]?.cells.map((cell) => <th key={cell.label} className="px-4 py-3 font-medium">{cell.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id} className="hover-row border-b border-line last:border-0">
                  {row.cells.map((cell, index) => (
                    <td key={cell.label} className="px-4 py-4">
                      {index === 0 ? (
                        <Link href={row.href} className="font-semibold">{cell.value}</Link>
                      ) : cell.badge ? (
                        <span className="inline-flex rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{cell.value}</span>
                      ) : (
                        <span className="text-grey">{cell.value || "—"}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
