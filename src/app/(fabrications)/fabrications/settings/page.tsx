import { PageHeader } from "@/components/pulse/page-header";
import { requireFabricationsUser } from "@/lib/auth";
import { SELL_RATES, TRADE_COST } from "@/lib/fabrications/pricing";

export const metadata = { title: "Rates" };

export default async function FabricationSettingsPage() {
  const profile = await requireFabricationsUser();
  if (profile.workspace_role !== "owner" && profile.workspace_role !== "admin" && profile.role !== "admin") {
    return <p role="alert">Rates are available to workspace admins.</p>;
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse Fabrications" title="Rates" />
      <div className="rounded-3xl border border-line bg-card p-5 text-sm">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="flex justify-between"><dt>Folding</dt><dd>£{SELL_RATES.folding}/h</dd></div>
          <div className="flex justify-between"><dt>Workshop</dt><dd>£{SELL_RATES.workshop}/h</dd></div>
          <div className="flex justify-between"><dt>Paint</dt><dd>£{SELL_RATES.paint}/h</dd></div>
          <div className="flex justify-between"><dt>Assembly</dt><dd>£{SELL_RATES.assembly}/h</dd></div>
          <div className="flex justify-between"><dt>Fitness Jobs</dt><dd>£{SELL_RATES.fitness}/h</dd></div>
          <div className="flex justify-between"><dt>Trade normal</dt><dd>£{TRADE_COST.normal}/h</dd></div>
          <div className="flex justify-between"><dt>Trade T1.5</dt><dd>£{TRADE_COST.saturday_t15}/h</dd></div>
          <div className="flex justify-between"><dt>Trade T2</dt><dd>£{TRADE_COST.saturday_2t}/h</dd></div>
        </dl>
      </div>
    </div>
  );
}
