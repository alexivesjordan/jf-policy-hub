"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { Download } from "lucide-react";
import { deleteLibraryItem, saveLibraryItem, type TenderActionState } from "@/features/tenders/actions";
import { dateLabel } from "@/features/tenders/format";
import { displayLibraryStatus, matchPolicy, type PolicyHit } from "@/features/tenders/library";
import { londonToday } from "@/features/tenders/dates";
import {
  LIBRARY_GROUPS,
  LIBRARY_STATUSES,
  LIBRARY_STATUS_LABEL,
  groupLabel,
  type LibraryDisplayStatus,
  type LibraryGroup,
} from "@/features/tenders/model";
import type { LibraryRecord, SubcontractorSummary } from "@/features/tenders/queries";
import { Banner, Button, Field, Input, Select, TextArea } from "@/components/pulse/ui";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<LibraryDisplayStatus, string> = {
  missing: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  draft: "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100",
  current: "bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100",
  expiring: "bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-100",
};

export function LibraryBoard({
  items,
  policies,
  subcontractors,
  owners,
  canEdit,
  canOpenOperations,
  canOpenPolicies,
}: {
  items: LibraryRecord[];
  policies: PolicyHit[];
  subcontractors: SubcontractorSummary[];
  owners: { id: string; name: string }[];
  canEdit: boolean;
  canOpenOperations: boolean;
  canOpenPolicies: boolean;
}) {
  const today = londonToday();
  const [editing, setEditing] = useState<LibraryRecord | null | "new">(null);
  const [group, setGroup] = useState<LibraryGroup>("policies");
  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        {/* File download, not a page navigation. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/sales/tenders/pack" className="interactive inline-flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          <Download className="size-4" aria-hidden="true" />
          Export Tender Pack
        </a>
      </div>
      {LIBRARY_GROUPS.map(([key, label]) => {
        const rows = items.filter((item) => item.group === key);
        return (
          <section key={key} className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{label}</h2>
              {canEdit ? (
                <button type="button" className="hover-link text-sm font-semibold underline" onClick={() => { setGroup(key); setEditing("new"); }}>Add</button>
              ) : null}
            </div>
            {rows.length === 0 && key !== "subcontractors" ? <p className="text-sm text-muted-foreground">Nothing to show</p> : null}
            <ul className="divide-y divide-line rounded-3xl border border-line bg-card">
              {rows.map((item) => {
                const shown = displayLibraryStatus(item.status, item.expiryDate, today);
                const policy = matchPolicy(item.policyMatch, policies);
                return (
                  <li key={item.id} className="hover-row flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">{item.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {item.ownerName || "No owner"}
                        {item.reviewDate ? ` · Review ${dateLabel(item.reviewDate)}` : ""}
                        {item.expiryDate ? ` · Expiry ${dateLabel(item.expiryDate)}` : ""}
                      </p>
                      <p className="flex flex-wrap gap-3 text-sm">
                        {policy ? (
                          canOpenPolicies ? (
                            <Link href={`/policies/${policy.id}`} className="hover-link font-semibold underline">Policy Hub</Link>
                          ) : (
                            <span>{policy.title}</span>
                          )
                        ) : null}
                        {item.hasFile ? <a href={`/sales/tenders/files/${item.id}`} className="hover-link font-semibold underline">{item.fileName || "File"}</a> : null}
                        {item.linkUrl ? <a href={item.linkUrl} target="_blank" rel="noreferrer" className="hover-link font-semibold underline">Link</a> : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_TONE[shown])}>{LIBRARY_STATUS_LABEL[shown]}</span>
                      {canEdit ? <button type="button" className="hover-link text-sm font-semibold underline" onClick={() => setEditing(item)}>Edit</button> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {key === "subcontractors" ? (
              <ul className="divide-y divide-line rounded-3xl border border-line bg-card">
                {subcontractors.length === 0 ? <li className="px-4 py-3 text-sm text-muted-foreground">Nothing to show</li> : null}
                {subcontractors.map((row) => {
                  const soon = row.insuranceExpiry ? displayLibraryStatus("current", row.insuranceExpiry, today) === "expiring" : false;
                  return (
                    <li key={row.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        {canOpenOperations ? (
                          <Link href={`/operations/subcontractors/${row.id}`} className="hover-link font-semibold underline">{row.name}</Link>
                        ) : <span className="font-semibold">{row.name}</span>}
                        <p className="text-sm text-muted-foreground">Insurance {row.insuranceExpiry ? dateLabel(row.insuranceExpiry) : "—"}</p>
                      </div>
                      {soon ? <span className={cn("w-fit rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_TONE.expiring)}>Expiring</span> : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        );
      })}
      {canEdit ? (
        <LibraryForm
          key={editing === "new" ? `new-${group}` : editing?.id ?? "closed"}
          item={editing === "new" ? null : editing}
          group={editing && editing !== "new" ? editing.group : group}
          owners={owners}
          open={editing != null}
          onOpenChange={(open) => { if (!open) setEditing(null); }}
        />
      ) : null}
    </div>
  );
}

function LibraryForm({
  item,
  group,
  owners,
  open,
  onOpenChange,
}: {
  item: LibraryRecord | null;
  group: LibraryGroup;
  owners: { id: string; name: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(saveLibraryItem, null as TenderActionState);
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    if (!state?.ok) return;
    onOpenChange(false);
    router.refresh();
  }, [state, onOpenChange, router]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(100%,36rem)] overflow-y-auto bg-card">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl">{item ? "Edit document" : "Add document"}</SheetTitle>
          <SheetDescription className="sr-only">{item ? "Edit document" : "Add document"}</SheetDescription>
        </SheetHeader>
        <form action={action} className="flex flex-col gap-4 px-4 pb-6">
          {item ? <input type="hidden" name="id" value={item.id} /> : null}
          {item?.seeded ? <input type="hidden" name="group_key" value={item.group} /> : null}
          {state && !state.ok ? <Banner tone="error">{state.message}</Banner> : null}
          {note ? <p className="text-sm" role="status">{note}</p> : null}
          {item?.seeded ? (
            <p className="text-sm"><span className="font-semibold">Group </span>{groupLabel(item.group)}</p>
          ) : (
            <Field label="Group">
              <Select name="group_key" defaultValue={group}>
                {LIBRARY_GROUPS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Title">
            <Input name="title" required maxLength={200} defaultValue={item?.title ?? ""} />
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={item?.status ?? "missing"}>
              {LIBRARY_STATUSES.map((status) => <option key={status} value={status}>{LIBRARY_STATUS_LABEL[status]}</option>)}
            </Select>
          </Field>
          <Field label="Owner">
            <Select name="owner_id" defaultValue={item?.ownerId ?? ""}>
              <option value="">Unassigned</option>
              {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
            </Select>
          </Field>
          <Field label="Review date">
            <Input name="review_date" type="date" defaultValue={item?.reviewDate ?? ""} />
          </Field>
          <Field label="Expiry date">
            <Input name="expiry_date" type="date" defaultValue={item?.expiryDate ?? ""} />
          </Field>
          <Field label="Link">
            <Input name="link_url" type="url" defaultValue={item?.linkUrl ?? ""} placeholder="https://" />
          </Field>
          <Field label="File">
            <Input name="file" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.txt,application/pdf" />
          </Field>
          {item?.hasFile ? (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="clear_file" value="1" />
              Remove file
            </label>
          ) : null}
          <Field label="Notes">
            <TextArea name="notes" maxLength={4000} defaultValue={item?.notes ?? ""} className="min-h-24" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || busy}>{pending ? "Saving" : "Save"}</Button>
            {item && !item.seeded ? (
              <Button
                type="button"
                variant="danger"
                disabled={pending || busy}
                onClick={() => start(async () => {
                  const result = await deleteLibraryItem(item.id);
                  setNote(result?.message ?? null);
                  if (result?.ok) {
                    onOpenChange(false);
                    router.refresh();
                  }
                })}
              >
                Delete
              </Button>
            ) : null}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
