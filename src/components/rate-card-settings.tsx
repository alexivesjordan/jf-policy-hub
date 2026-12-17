"use client";

import { useActionState } from "react";
import { Banner, Button, Field, Input } from "@/components/pulse/ui";
import { saveRateCard } from "@/features/operations/actions";
import { RATE_CATEGORIES, rateCardConfig } from "@/lib/pricer/rate-card";

export function RateCardSettings({ stored, locked = false }: { stored: unknown; locked?: boolean }) {
  const card = rateCardConfig(stored);
  const [state, action, pending] = useActionState(saveRateCard, null);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Travel flat £"><Input name="travelFlat" inputMode="decimal" required defaultValue={String(card.travelFlat)} disabled={locked} /></Field>
        <Field label="Included miles"><Input name="travelIncludedMiles" inputMode="decimal" required defaultValue={String(card.travelIncludedMiles)} disabled={locked} /></Field>
        <Field label="£ per mile after that"><Input name="travelPerMile" inputMode="decimal" required defaultValue={String(card.travelPerMile)} disabled={locked} /></Field>
        <Field label="Hotel £ / person / night"><Input name="hotelPerPersonNight" inputMode="decimal" required defaultValue={String(card.hotelPerPersonNight)} disabled={locked} /></Field>
        <Field label="Hotel drive hours"><Input name="hotelDriveHours" inputMode="decimal" required defaultValue={String(card.hotelDriveHours)} disabled={locked} /></Field>
        <Field label="Hotel day hours"><Input name="hotelDayHours" inputMode="decimal" required defaultValue={String(card.hotelDayHours)} disabled={locked} /></Field>
        <Field label="Rig materials £"><Input name="rigMaterials" inputMode="decimal" required defaultValue={String(card.rigMaterials)} disabled={locked} /></Field>
        <Field label="Bolting £"><Input name="bolting" inputMode="decimal" required defaultValue={String(card.bolting)} disabled={locked} /></Field>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[11px] font-semibold uppercase tracking-wide text-grey">
              <th className="py-2 pr-3 font-semibold">Category</th>
              <th className="py-2 pr-3 font-semibold">Ground</th>
              <th className="py-2 font-semibold">Upper</th>
            </tr>
          </thead>
          <tbody>
            {RATE_CATEGORIES.map(([id, label]) => (
              <tr key={id} className="border-b border-line">
                <td className="py-2 pr-3 font-semibold">
                  {label}
                  <input type="hidden" name="rateId" value={id} />
                </td>
                <td className="py-2 pr-3"><Input name="ground" inputMode="decimal" required defaultValue={String(card.categories[id].ground)} disabled={locked} aria-label={`${label} ground`} /></td>
                <td className="py-2"><Input name="upper" inputMode="decimal" required defaultValue={String(card.categories[id].upper)} disabled={locked} aria-label={`${label} upper`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Field label="Reason"><Input name="reason" required disabled={locked} /></Field>
      {state ? <Banner tone={state.ok ? "success" : "error"}>{state.message}</Banner> : null}
      <Button type="submit" disabled={locked || pending}>{pending ? "Saving…" : "Save rate card"}</Button>
    </form>
  );
}
