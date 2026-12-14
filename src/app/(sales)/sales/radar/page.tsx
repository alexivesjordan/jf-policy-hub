import Link from "next/link";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { OpportunityList } from "@/components/radar/opportunity-list";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { canEditRadar, requireRadarUser } from "@/features/radar/access";
import { loadOpportunityList, loadViewCounts, parseListQuery } from "@/features/radar/list";
import { trackedTenderMap } from "@/features/tenders/queries";
import { createClient } from "@/lib/supabase/server";
import { oneParam } from "@/lib/utils";

export const metadata = { title: "Opportunities" };

const UUID = /^[0-9a-f-]{36}$/i;

export default function RadarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RadarScreen searchParams={searchParams} />
    </Suspense>
  );
}

async function RadarScreen({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const profile = await requireRadarUser();
  const params = await searchParams;
  const notice = oneParam(params.notice) ?? "";
  if (UUID.test(notice)) redirect(`/sales/radar/${notice}`);
  const jar = await cookies();
  const remembered = Number(jar.get("radar_size")?.value);
  const query = parseListQuery(params, Number.isFinite(remembered) ? remembered : null);
  const [list, counts, owners, admin, savedViews] = await Promise.all([
    loadOpportunityList(query, profile.id),
    loadViewCounts(profile.id),
    ownerChoices(),
    settingsAdmin(),
    savedViewsFor(profile.id),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse Sales"
        title="Opportunities"
        actions={admin ? <Link href="/sales/radar/settings" className="hover-chip inline-flex h-11 items-center rounded-full border border-line px-4 text-sm font-semibold">Settings</Link> : null}
      />
      {list.error ? <p role="alert" className="text-sm">{list.error}</p> : null}
      <OpportunityList
        query={{ ...query, page: list.page }}
        rows={list.rows}
        total={list.total}
        page={list.page}
        pages={list.pages}
        owners={owners}
        canEdit={canEditRadar(profile)}
        viewCounts={counts}
        savedViews={savedViews}
        tracked={await trackedTenderMap(list.rows.map((row) => row.id))}
      />
    </div>
  );
}

async function ownerChoices() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("radar_owner_choices");
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { id?: string; full_name?: string };
    return row.id ? [{ id: row.id, name: row.full_name || "Colleague" }] : [];
  });
}

async function savedViewsFor(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("radar_saved_views").select("id, name, query, owner_id, shared");
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { id?: string; name?: string; query?: string; owner_id?: string; shared?: boolean };
    if (!row.id || !row.name) return [];
    if (row.owner_id !== userId && !row.shared) return [];
    return [{ id: row.id, name: row.name, query: row.query ?? "" }];
  });
}

async function settingsAdmin() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_is_admin");
  return !error && data === true;
}
