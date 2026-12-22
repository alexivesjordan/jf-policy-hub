"use client";

import { useState } from "react";
import type { StatementRule } from "@/features/logistics/commercial-invoice/statements";

type Rule = StatementRule & { id: string };
const blank = { incoterm: "", destinationCountry: "", carrier: "", statementText: "", extraLine: "", priority: 0, active: true };

export function CustomsStatementRules({ initial }: { initial: Rule[] }) {
  const [rules, setRules] = useState<Rule[]>(initial);
  const [draft, setDraft] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load() {
    const res = await fetch("/api/logistics/customs-statements");
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "The rules could not be read.");
    setRules(json.rules ?? []);
  }

  async function save(body: Record<string, unknown>) {
    setError("");
    const res = await fetch("/api/logistics/customs-statements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "That rule could not be saved.");
    await load();
  }

  return (
    <div className="space-y-4">
      {error ? <p role="alert" className="font-semibold">{error}</p> : null}
      <div className="overflow-x-auto rounded-3xl border border-line bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-grey">
              <th className="px-4 py-3 font-medium">Incoterm</th>
              <th className="px-4 py-3 font-medium">Destination</th>
              <th className="px-4 py-3 font-medium">Carrier</th>
              <th className="px-4 py-3 font-medium">Statement</th>
              <th className="px-4 py-3 font-medium">Priority</th>
              <th className="px-4 py-3 font-medium">Active</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={rule.id} className="hover-row border-b border-line last:border-0">
                <td className="px-4 py-4">{rule.incoterm || "Any"}</td>
                <td className="px-4 py-4">{rule.destinationCountry || "Any"}</td>
                <td className="px-4 py-4">{rule.carrier || "Any"}</td>
                <td className="px-4 py-4">{rule.statementText}{rule.extraLine ? ` / ${rule.extraLine}` : ""}</td>
                <td className="px-4 py-4">{rule.priority}</td>
                <td className="px-4 py-4">{rule.active ? "Yes" : "No"}</td>
                <td className="px-4 py-4">
                  <button type="button" className="hover-surface font-semibold" onClick={() => { setEditing(rule.id); setDraft({ incoterm: rule.incoterm ?? "", destinationCountry: rule.destinationCountry ?? "", carrier: rule.carrier ?? "", statementText: rule.statementText, extraLine: rule.extraLine ?? "", priority: rule.priority, active: rule.active }); }}>Edit</button>
                  {rule.active ? <button type="button" className="hover-surface ml-3 font-semibold" onClick={() => void save({ id: rule.id, incoterm: rule.incoterm, destinationCountry: rule.destinationCountry, carrier: rule.carrier, statementText: rule.statementText, extraLine: rule.extraLine, priority: rule.priority, active: false }).catch((err: unknown) => setError(err instanceof Error ? err.message : "That rule could not be saved."))}>Deactivate</button> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="grid gap-3 rounded-3xl border border-line bg-card p-5 md:grid-cols-3" onSubmit={(event) => {
        event.preventDefault();
        void save({
          id: editing ?? undefined,
          incoterm: draft.incoterm || null,
          destinationCountry: draft.destinationCountry || null,
          carrier: draft.carrier || null,
          statementText: draft.statementText,
          extraLine: draft.extraLine || null,
          priority: Number(draft.priority),
          active: draft.active,
        }).then(() => { setDraft(blank); setEditing(null); }).catch((err: unknown) => setError(err instanceof Error ? err.message : "That rule could not be saved."));
      }}>
        <label className="text-sm font-semibold">Incoterm<input className="mt-1 w-full rounded-xl border border-line px-3 py-2" value={draft.incoterm} onChange={(event) => setDraft({ ...draft, incoterm: event.currentTarget.value })} /></label>
        <label className="text-sm font-semibold">Destination<input className="mt-1 w-full rounded-xl border border-line px-3 py-2" value={draft.destinationCountry} onChange={(event) => setDraft({ ...draft, destinationCountry: event.currentTarget.value })} /></label>
        <label className="text-sm font-semibold">Carrier<input className="mt-1 w-full rounded-xl border border-line px-3 py-2" value={draft.carrier} onChange={(event) => setDraft({ ...draft, carrier: event.currentTarget.value })} /></label>
        <label className="text-sm font-semibold md:col-span-2">Statement<span className="mt-1 block text-xs font-normal opacity-70">Use {"{buyerVat}"} for the Buyer VAT. A blank Buyer VAT omits it.</span><textarea className="mt-1 w-full rounded-xl border border-line px-3 py-2" rows={3} value={draft.statementText} onChange={(event) => setDraft({ ...draft, statementText: event.currentTarget.value })} /></label>
        <label className="text-sm font-semibold">Extra line<input className="mt-1 w-full rounded-xl border border-line px-3 py-2" value={draft.extraLine} onChange={(event) => setDraft({ ...draft, extraLine: event.currentTarget.value })} /></label>
        <label className="text-sm font-semibold">Priority<input type="number" className="mt-1 w-full rounded-xl border border-line px-3 py-2" value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: Number(event.currentTarget.value) })} /></label>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.currentTarget.checked })} />Active</label>
        <button type="submit" className="hover-chip inline-flex h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">{editing ? "Save" : "Add"}</button>
      </form>
    </div>
  );
}
