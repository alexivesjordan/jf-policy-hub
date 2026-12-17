"use client";

import { useActionState } from "react";
import { FormStatus } from "@/components/hr/form-status";
import { Button, Input } from "@/components/pulse/ui";
import { deleteBlackout, saveBlackout } from "@/features/people/blackout-actions";
import { formatPulseDay, type BlackoutWindow } from "@/lib/hr/blackouts";

export function BlackoutManager({
  blackouts,
  departments,
}: {
  blackouts: BlackoutWindow[];
  departments: string[];
}) {
  const [state, action, pending] = useActionState(saveBlackout, null);
  return (
    <section id="blackouts" className="space-y-4">
      <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Blackout dates</h2>
      <div className="overflow-hidden rounded-3xl border border-line bg-card">
        {blackouts.length === 0 ? <p className="px-5 py-8 font-display text-xl">No blackout dates</p> : (
          <ul>
            {blackouts.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 last:border-0">
                <div>
                  <p className="font-semibold">{item.label}</p>
                  <p className="text-sm text-grey">{formatPulseDay(item.startDate)} – {formatPulseDay(item.endDate)}</p>
                </div>
                <span className="inline-flex rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{item.scope === "company" ? "Company" : item.department}</span>
                <DeleteBlackout id={item.id} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <form action={action} className="grid gap-3 rounded-3xl border border-line bg-card p-5 sm:grid-cols-2">
        <label className="text-sm font-semibold">Scope
          <select name="scope" aria-label="Scope" defaultValue="company" className="hover-surface mt-1 h-11 w-full rounded-2xl border border-line bg-field px-3">
            <option value="company">Company</option>
            <option value="department">Department</option>
          </select>
        </label>
        <label className="text-sm font-semibold">Department
          <Input className="mt-1" name="department" list="blackout-departments" aria-label="Department" />
          <datalist id="blackout-departments">
            {departments.map((department) => <option key={department} value={department} />)}
          </datalist>
        </label>
        <label className="text-sm font-semibold">From
          <Input className="mt-1" type="date" name="start" required aria-label="From" />
        </label>
        <label className="text-sm font-semibold">To
          <Input className="mt-1" type="date" name="end" required aria-label="To" />
        </label>
        <label className="text-sm font-semibold sm:col-span-2">Label
          <Input className="mt-1" name="label" required maxLength={80} aria-label="Label" placeholder="Peak install season" />
        </label>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save blackout"}</Button>
          <FormStatus state={state} />
        </div>
      </form>
    </section>
  );
}

function DeleteBlackout({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deleteBlackout, null);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Removing…" : "Remove"}</Button>
      <FormStatus state={state} />
    </form>
  );
}
