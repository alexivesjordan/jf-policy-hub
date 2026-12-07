import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PageHeader } from "@/components/pulse/page-header";
import { requireRadarUser } from "@/features/radar/access";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Opportunity" };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  await requireRadarUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("radar_opportunity_list").select("id, headline, title, company_name, place, region, kind").eq("id", id).maybeSingle();
  if (!data) notFound();
  const row = data as { headline?: string; title?: string; company_name?: string; place?: string; region?: string; kind?: string };
  return (
    <div className="space-y-6">
      <Link href="/sales/radar" className="hover-link text-sm font-semibold underline">Opportunities</Link>
      <PageHeader
        eyebrow={`Opportunity · ${row.kind?.replaceAll("_", " ") || "Opportunity"}`}
        title={row.headline || row.title || "Opportunity"}
      />
      <p className="text-sm text-grey">{[row.company_name, [row.place, row.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>
    </div>
  );
}
