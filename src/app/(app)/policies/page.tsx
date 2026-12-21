import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Search } from "lucide-react";
import { listAmendments, listCategories, listPolicies } from "@/features/policies/queries";
import { formatDate, formatTimestamp, londonToday, needsDocument, plusDays, statusLabel } from "@/lib/format";
import { moduleAllows } from "@/lib/access";
import { oneParam } from "@/lib/utils";
import { Badge, Select, TextLink } from "@/components/pulse/ui";
import { PageHeader } from "@/components/pulse/page-header";
import { searchPillClass, tableHeadCellClass, tableHeadRowClass, tableScrollClass } from "@/components/pulse/list-chrome";
import { EmptyState, PageSkeleton } from "@/components/pulse/states";
import { StatusTabs } from "@/components/status-tabs";
import { getCurrentProfile, requireUser } from "@/lib/auth";

export const instant = false;
export const metadata = { title: "Policies" };

export default function PoliciesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PoliciesBody searchParams={searchParams} />
    </Suspense>
  );
}

async function PoliciesBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  await requireUser();
  const profile = await getCurrentProfile();
  const params = await searchParams;
  const q = oneParam(params.q) ?? "";
  const category = oneParam(params.category) ?? "";
  const status = oneParam(params.status) ?? "";
  const due = oneParam(params.due) === "1" || status === "needs-review";
  const needs = oneParam(params.needs) === "1";
  const today = londonToday();
  const categories = await listCategories();
  const suggestions = await listAmendments("pending");
  let policies = await listPolicies({
    q,
    category,
    status: status === "needs-review" ? "" : status,
    reviewBefore: due ? plusDays(today, 30) : undefined,
  });

  if (needs) {
    policies = policies.filter((policy) => needsDocument(policy));
  }

  const pill = (next: string) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (category) search.set("category", category);
    if (needs) search.set("needs", "1");
    if (next) search.set("status", next);
    const text = search.toString();
    return text ? `/policies?${text}` : "/policies";
  };
  const editor = profile ? moduleAllows(profile, "people", "edit") : false;

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        eyebrow="Pulse Policy"
        title="Policies"
        actions={
          <>
            {editor ? <TextLink href="/admin/categories" variant="secondary">Categories</TextLink> : null}
            <TextLink href="/policies/upload" variant="secondary">Upload</TextLink>
            <TextLink href="/policies/new">New policy</TextLink>
          </>
        }
      />

      <StatusTabs
        label="Policy status"
        value={status === "needs-review" || due ? "needs-review" : status}
        tabs={[
          { value: "", label: "All", href: pill("") },
          { value: "draft", label: "Draft", href: pill("draft") },
          { value: "active", label: "Active", href: pill("active") },
          { value: "needs-review", label: "Needs review", href: pill("needs-review") },
          { value: "archived", label: "Archived", href: pill("archived") },
        ]}
      />

      <form className="flex flex-wrap items-center gap-3" method="get">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        {needs ? <input type="hidden" name="needs" value="1" /> : null}
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" aria-hidden="true" />
          <input name="q" defaultValue={q} placeholder="Search" className={searchPillClass} />
        </label>
        <label className="text-sm">
          <span className="sr-only">Category</span>
          <Select name="category" searchable defaultValue={category} aria-label="Category" className="h-11 rounded-full">
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item.id} value={item.slug}>{item.name}</option>
            ))}
          </Select>
        </label>
        <button type="submit" className="hover-chip inline-flex h-11 items-center rounded-full border border-line bg-card px-4 text-sm font-semibold">Filter</button>
        <p className="ml-auto text-sm text-grey">{policies.length} {policies.length === 1 ? "policy" : "policies"}</p>
      </form>

      {suggestions.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Suggestions</h2>
          <ul className="overflow-hidden rounded-3xl border border-line bg-card">
            {suggestions.map((item) => (
              <li key={item.id} className="border-b border-line last:border-0">
                <Link href={`/amendments/${item.id}`} className="hover-row flex min-h-14 items-center justify-between gap-3 px-4 py-4">
                  <span className="min-w-0 truncate">
                    <span className="font-semibold">{item.policy?.title ?? "Policy"}</span>
                    <span className="text-grey"> · {item.summary}</span>
                  </span>
                  <span className="shrink-0 text-sm text-grey">{formatTimestamp(item.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {policies.length === 0 ? (
        <EmptyState
          title="No policies match those filters"
          action={<TextLink href="/policies/new">Write a new policy</TextLink>}
        />
      ) : (
        <>
          <div className={`hidden md:block ${tableScrollClass}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={tableHeadRowClass}>
                  <th className={tableHeadCellClass}>Policy</th>
                  <th className={tableHeadCellClass}>Category</th>
                  <th className={tableHeadCellClass}>Review</th>
                  <th className={tableHeadCellClass}>Status</th>
                </tr>
              </thead>
              <tbody>
                {policies.map((policy) => {
                  const empty = needsDocument(policy);
                  return (
                    <tr key={policy.id} className="hover-row border-b border-line last:border-0">
                      <td className="px-4 py-4">
                        <Link href={`/policies/${policy.id}`} className="font-semibold">{policy.title}</Link>
                      </td>
                      <td className="px-4 py-4 text-grey">{policy.category?.name ?? "Uncategorised"}</td>
                      <td className="px-4 py-4 text-grey">{formatDate(policy.review_date)}</td>
                      <td className="px-4 py-4">
                        <span className="flex flex-wrap gap-2">
                          <Badge tone={policy.status}>{statusLabel(policy.status)}</Badge>
                          {empty ? <Badge tone="pending">Needs a document</Badge> : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">
            {policies.map((policy) => {
              const empty = needsDocument(policy);
              return (
                <li key={policy.id}>
                  <Link href={`/policies/${policy.id}`} className="hover-card block rounded-3xl border border-line bg-card px-5 py-4">
                    <span className="block font-semibold">{policy.title}</span>
                    <span className="mt-1 block text-sm text-grey">{policy.category?.name ?? "Uncategorised"} · Review {formatDate(policy.review_date)}</span>
                    <span className="mt-2 flex flex-wrap gap-2">
                      <Badge tone={policy.status}>{statusLabel(policy.status)}</Badge>
                      {empty ? <Badge tone="pending">Needs a document</Badge> : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
