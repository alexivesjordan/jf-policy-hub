import { LandedCostApp } from "@/components/logistics/landed-cost-app";
import { PageHeader } from "@/components/pulse/page-header";

export const metadata = { title: "Landed cost" };

export default function LandedCostPage() {
  return (
    <div className="min-w-0 space-y-6">
      <PageHeader eyebrow="Pulse Logistics" title="Landed cost" />
      <LandedCostApp />
    </div>
  );
}
