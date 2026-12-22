"use client";

import { useMemo, useState } from "react";
import { saveFabQuote } from "@/features/fabrications/actions";
import { priceQuote } from "@/lib/fabrications/pricing";
import { emptyLabour, OVERTIME_BANDS, WORK_TYPES, type LabourHours, type MaterialLine, type QuoteCategory } from "@/lib/fabrications/types";
import { Button, Field, Input } from "@/components/pulse/ui";

const WORK_LABEL: Record<(typeof WORK_TYPES)[number], string> = {
  folding: "Folding",
  workshop: "Workshop",
  paint: "Paint",
  assembly: "Assembly",
  fitness: "Fitness Jobs",
};

const BAND_LABEL: Record<(typeof OVERTIME_BANDS)[number], string> = {
  normal: "Normal",
  saturday_t15: "Sat T1.5",
  saturday_2t: "Sat 2T",
  sunday_2t: "Sun 2T",
};

function money(value: number) {
  return `£${value.toFixed(2)}`;
}

export function QuoteBuilder({
  quoteId,
  initial,
}: {
  quoteId?: string;
  initial?: {
    customerName: string;
    customerEmail: string;
    poNumber: string;
    jordanRef: string;
    description: string;
    promisedOn: string;
    priority: string;
    notes: string;
    category: QuoteCategory;
    jobKind: string;
    quotedOn: string;
    labour: LabourHours;
    materials: MaterialLine[];
    extras: number;
  };
}) {
  const [category, setCategory] = useState<QuoteCategory>(initial?.category ?? "fabrication");
  const [labour, setLabour] = useState<LabourHours>(initial?.labour ?? emptyLabour());
  const [materials, setMaterials] = useState<MaterialLine[]>(initial?.materials?.length ? initial.materials : [{ id: "m1", description: "", qty: 1, unitCost: 0 }]);
  const [extras, setExtras] = useState(initial?.extras ?? 0);
  const totals = useMemo(() => priceQuote({ category, labour, materials, extrasNotAllowedFor: extras }), [category, labour, materials, extras]);

  return (
    <form action={saveFabQuote} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <input type="hidden" name="id" value={quoteId ?? ""} />
      <input type="hidden" name="labour" value={JSON.stringify(labour)} />
      <input type="hidden" name="materials" value={JSON.stringify(materials)} />
      <input type="hidden" name="extras" value={String(extras)} />
      <input type="hidden" name="category" value={category} />
      <div className="space-y-5 rounded-3xl border border-line bg-card p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer"><Input name="customerName" required defaultValue={initial?.customerName} /></Field>
          <Field label="Customer email"><Input name="customerEmail" type="email" defaultValue={initial?.customerEmail} /></Field>
          <Field label="PO"><Input name="poNumber" defaultValue={initial?.poNumber} /></Field>
          <Field label="Jordan ref"><Input name="jordanRef" defaultValue={initial?.jordanRef} /></Field>
          <Field label="Date quoted"><Input name="quotedOn" type="date" defaultValue={initial?.quotedOn} /></Field>
          <Field label="Promised"><Input name="promisedOn" type="date" defaultValue={initial?.promisedOn} /></Field>
          <Field label="Priority">
            <select name="priority" defaultValue={initial?.priority ?? "normal"} className="h-11 w-full rounded-2xl border border-line bg-field px-3">
              {["low", "normal", "high", "urgent"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </Field>
          <Field label="Job">
            <select name="jobKind" defaultValue={initial?.jobKind ?? "external"} className="h-11 w-full rounded-2xl border border-line bg-field px-3">
              <option value="external">External</option>
              <option value="internal">Internal fitness</option>
            </select>
          </Field>
        </div>
        <Field label="Description"><Input name="description" defaultValue={initial?.description} /></Field>
        <div className="flex flex-wrap gap-2">
          {([
            ["fabrication", "Fabrication only"],
            ["fabrication_coating", "Fabrication + Powder Coating"],
            ["coating", "Powder Coating only"],
          ] as const).map(([value, label]) => (
            <button key={value} type="button" onClick={() => setCategory(value)} className={`rounded-full px-4 py-2 text-sm font-semibold ${category === value ? "bg-red text-white" : "border border-line"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-grey">
                <th className="py-2">Work</th>
                {OVERTIME_BANDS.map((band) => <th key={band} className="py-2">{BAND_LABEL[band]}</th>)}
              </tr>
            </thead>
            <tbody>
              {WORK_TYPES.map((work) => (
                <tr key={work} className="border-t border-line">
                  <td className="py-2 font-semibold">{WORK_LABEL[work]}</td>
                  {OVERTIME_BANDS.map((band) => (
                    <td key={band} className="py-2 pr-2">
                      <input
                        type="number"
                        min={0}
                        step={0.25}
                        value={labour[work][band]}
                        onChange={(event) => setLabour({ ...labour, [work]: { ...labour[work], [band]: Number(event.target.value) } })}
                        className="h-11 w-20 rounded-2xl border border-line bg-field px-2"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-2">
          {materials.map((line, index) => (
            <div key={line.id} className="grid gap-2 sm:grid-cols-[1fr_5rem_7rem]">
              <Input value={line.description} placeholder={line.misc ? "MISC" : "Material"} onChange={(event) => setMaterials(materials.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} />
              <Input type="number" value={line.qty} onChange={(event) => setMaterials(materials.map((row, i) => i === index ? { ...row, qty: Number(event.target.value) } : row))} />
              <Input type="number" value={line.unitCost} onChange={(event) => setMaterials(materials.map((row, i) => i === index ? { ...row, unitCost: Number(event.target.value) } : row))} />
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" className="rounded-full border border-line px-4 py-2 text-sm font-semibold" onClick={() => setMaterials([...materials, { id: `m${materials.length + 1}`, description: "", qty: 1, unitCost: 0 }])}>Add line</button>
            <button type="button" className="rounded-full border border-line px-4 py-2 text-sm font-semibold" onClick={() => setMaterials([...materials, { id: `misc${materials.length + 1}`, description: "MISC", qty: 1, unitCost: 0, misc: true }])}>MISC</button>
          </div>
        </div>
        <Field label="Notes"><Input name="notes" defaultValue={initial?.notes} /></Field>
        <Button type="submit">Save</Button>
      </div>
      <aside className="space-y-4">
        <div className="rounded-3xl border border-line bg-card p-5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Totals</p>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between"><dt>Materials</dt><dd>{money(totals.materials)}</dd></div>
            <div className="flex justify-between"><dt>Markup</dt><dd>{money(totals.markup)}</dd></div>
            <div className="flex justify-between"><dt>Labour</dt><dd>{money(totals.labourSell)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Total ex VAT</dt><dd>{money(totals.totalExVat)}</dd></div>
            <div className="flex justify-between"><dt>VAT</dt><dd>{money(totals.vat)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Total inc VAT</dt><dd>{money(totals.totalIncVat)}</dd></div>
          </dl>
        </div>
        <div className="rounded-3xl border border-line bg-card p-5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Profit</p>
          <label className="mt-3 block">Extras not allowed for
            <input type="number" value={extras} onChange={(event) => setExtras(Number(event.target.value))} className="mt-1 h-11 w-full rounded-2xl border border-line bg-field px-3" />
          </label>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between"><dt>Labour cost</dt><dd>{money(totals.labourCost)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Profit</dt><dd>{money(totals.profit)}</dd></div>
          </dl>
        </div>
      </aside>
    </form>
  );
}
