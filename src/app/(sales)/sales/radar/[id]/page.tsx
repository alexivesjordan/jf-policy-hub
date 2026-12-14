import { notFound } from "next/navigation";
import { connection } from "next/server";
import { OpportunityDetailView } from "@/components/radar/opportunity-detail";
import { canEditRadar, requireRadarUser } from "@/features/radar/access";
import { loadOpportunityDetail } from "@/features/radar/detail";
import { trackedTenderMap } from "@/features/tenders/queries";
import { hubspotConnected } from "@/features/radar/hubspot";
import { createClient } from "@/lib/supabase/server";
import { oneParam } from "@/lib/utils";

export const metadata = { title: "Opportunity" };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function OpportunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const profile = await requireRadarUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const item = await loadOpportunityDetail(id);
  if (!item) notFound();
  const query = await searchParams;
  const [owners, connected, tracked] = await Promise.all([ownerChoices(), hubspotReady(), trackedTenderMap([id])]);
  return (
    <OpportunityDetailView
      item={item}
      tab={oneParam(query.tab) ?? "overview"}
      canEdit={canEditRadar(profile)}
      owners={owners}
      hubspotConnected={connected}
      trackedId={tracked[id] ?? null}
    />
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

async function hubspotReady() {
  const token = process.env.HUBSPOT_PRIVATE_APP_TOKEN?.trim() ?? "";
  if (!hubspotConnected(token)) return false;
  const supabase = await createClient();
  const settings = await supabase.from("radar_settings").select("hubspot_pipeline_id, hubspot_stage_id").eq("id", true).maybeSingle();
  const row = settings.data as { hubspot_pipeline_id?: string | null; hubspot_stage_id?: string | null } | null;
  return Boolean(row?.hubspot_pipeline_id && row?.hubspot_stage_id);
}
