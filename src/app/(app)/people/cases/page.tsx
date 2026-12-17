import { Suspense } from "react";
import { connection } from "next/server";
import { Directory } from "@/components/people/directory";
import { PageHeader } from "@/components/pulse/page-header";
import { PageSkeleton } from "@/components/pulse/states";
import { TextLink } from "@/components/pulse/ui";
import { loadCases, loadHrHome } from "@/features/hr/queries";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Cases" };

export default function CasesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Cases />
    </Suspense>
  );
}

async function Cases() {
  await connection();
  await requireUser();
  const [cases, home] = await Promise.all([loadCases(), loadHrHome()]);
  if (home.mfaRequired) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Pulse People" title="Cases" />
        <p className="text-sm font-semibold">Turn on two-step sign-in to open this.</p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pulse People" title="Cases" actions={<TextLink href="/people/cases/new">Open a case</TextLink>} />
      <Directory
        noun="cases"
        singular="case"
        empty="No cases"
        rows={cases.map((item) => ({
          id: item.id,
          href: `/people/cases/${item.id}`,
          cells: [
            { label: "Case", value: item.title },
            { label: "Stage", value: item.stage, badge: true },
            { label: "Due", value: item.due || "—" },
          ],
        }))}
      />
    </div>
  );
}
