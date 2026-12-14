import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { LibraryBoard } from "@/components/tenders/library-board";
import { TenderRegister } from "@/components/tenders/register";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { canEditRadar, requireRadarUser } from "@/features/radar/access";
import { parseTenderFilters } from "@/features/tenders/filters";
import {
  buyerSuggestions,
  loadLibrary,
  loadPolicies,
  loadSubcontractorSummaries,
  loadTenderRegister,
  salesOwners,
} from "@/features/tenders/queries";
import { canUseOperations, canUsePeople } from "@/lib/access";
import { cn } from "@/lib/utils";

export const metadata = { title: "Tenders" };

export default function TendersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TendersScreen searchParams={searchParams} />
    </Suspense>
  );
}

async function TendersScreen({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const profile = await requireRadarUser();
  const params = await searchParams;
  const tab = (Array.isArray(params.tab) ? params.tab[0] : params.tab) === "library" ? "library" : "register";
  const filters = parseTenderFilters(params, profile.id);
  const canEdit = canEditRadar(profile);
  const [owners, buyers, register, library, policies, subcontractors] = await Promise.all([
    salesOwners(),
    tab === "register" ? buyerSuggestions() : Promise.resolve([]),
    tab === "register" ? loadTenderRegister(filters) : Promise.resolve(null),
    tab === "library" ? loadLibrary() : Promise.resolve([]),
    tab === "library" ? loadPolicies() : Promise.resolve([]),
    tab === "library" ? loadSubcontractorSummaries() : Promise.resolve([]),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse Sales"
        title="Tenders"
        actions={
          <nav className="flex rounded-full bg-muted p-1" aria-label="Tenders">
            <Tab href="/sales/tenders" current={tab === "register"}>Register</Tab>
            <Tab href="/sales/tenders?tab=library" current={tab === "library"}>Library</Tab>
          </nav>
        }
      />
      {tab === "library" ? (
        <LibraryBoard
          items={library}
          policies={policies}
          subcontractors={subcontractors}
          owners={owners}
          canEdit={canEdit}
          canOpenOperations={canUseOperations(profile)}
          canOpenPolicies={canUsePeople(profile)}
        />
      ) : register ? (
        <TenderRegister
          filters={filters}
          rows={register.rows}
          total={register.total}
          value={register.value}
          page={register.page}
          pages={register.pages}
          owners={owners}
          buyers={buyers}
          canEdit={canEdit}
          userId={profile.id}
          error={register.error}
        />
      ) : null}
    </div>
  );
}

function Tab({ href, current, children }: { href: string; current: boolean; children: string }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold",
        current ? "bg-primary text-primary-foreground" : "hover-tab text-foreground",
      )}
    >
      {children}
    </Link>
  );
}
