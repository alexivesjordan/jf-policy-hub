import Link from "next/link";
import { connection } from "next/server";
import { PageHeader } from "@/components/pulse/page-header";
import { SubcontractorDirectory } from "@/components/subcontractor-directory";
import { requireOperationsUser } from "@/lib/auth";
import { emailNeedsCheck, insuranceInDate } from "@/lib/subcontractors/capability";
import { listSubcontractorRecords } from "@/features/subcontractors/queries";

export const metadata = { title: "Subcontractors" };

export default async function SubcontractorsPage() {
  await connection();
  await requireOperationsUser();
  const today = new Date().toISOString().slice(0, 10);
  let rows: Awaited<ReturnType<typeof listSubcontractorRecords>> = [];
  let error = "";
  try {
    rows = await listSubcontractorRecords(true);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load subcontractors.";
  }
  return (
    <div className="min-w-0 space-y-6">
      <PageHeader eyebrow="Pulse Operations" title="Subcontractors" actions={<Link className="hover-chip inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground" href="/operations/subcontractors/new">Add subcontractor</Link>} />
      {error ? <p className="text-sm">{error}</p> : null}
      <SubcontractorDirectory
        rows={rows.map((row) => ({
          id: row.id,
          name: row.name,
          status: row.status,
          contactName: row.contactName ?? "",
          emails: row.emails,
          phone: row.phone ?? "",
          regions: row.regions,
          jobTypes: row.jobTypes,
          covered: insuranceInDate(row.insurance, today),
          emailCheck: emailNeedsCheck(row.emails),
        }))}
      />
    </div>
  );
}
