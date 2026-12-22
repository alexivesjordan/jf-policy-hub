import Link from "next/link";
import { PageHeader } from "@/components/pulse/page-header";
import { loadFabBoard } from "@/features/fabrications/queries";
import { requireFabricationsUser } from "@/lib/auth";

export const metadata = { title: "Fabrications" };

export default async function FabricationsOverviewPage() {
  await requireFabricationsUser();
  const board = await loadFabBoard();
  const openJobs = board.jobs.filter((job) => job.stage !== "booked_in_or_collected");
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse Fabrications"
        title="Overview"
        actions={<Link href="/fabrications/quotes/new" className="inline-flex h-11 items-center rounded-full bg-red px-4 text-sm font-semibold text-white">New quote</Link>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Link href="/fabrications/quotes" className="rounded-3xl border border-line bg-card px-5 py-6">
          <p className="text-xs text-grey">Quotes</p>
          <p className="mt-2 font-display text-3xl">{board.quotes.length}</p>
        </Link>
        <Link href="/fabrications/jobs" className="rounded-3xl border border-line bg-card px-5 py-6">
          <p className="text-xs text-grey">Open jobs</p>
          <p className="mt-2 font-display text-3xl">{openJobs.length}</p>
        </Link>
        <Link href="/fabrications/fabrication" className="rounded-3xl border border-line bg-card px-5 py-6">
          <p className="text-xs text-grey">In fabrication</p>
          <p className="mt-2 font-display text-3xl">{board.jobs.filter((job) => job.stage === "fabrication").length}</p>
        </Link>
      </div>
    </div>
  );
}
