import { connection } from "next/server";
import { requireRadarUser } from "@/features/radar/access";
import { tendersToCsv } from "@/features/tenders/csv";
import { parseTenderFilters } from "@/features/tenders/filters";
import { dateLabel, moneyLabel } from "@/features/tenders/format";
import { SOURCE_LABEL, STAGE_LABEL } from "@/features/tenders/model";
import { loadTenderExport } from "@/features/tenders/queries";

export async function GET(request: Request) {
  await connection();
  const profile = await requireRadarUser();
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const filters = parseTenderFilters(params, profile.id);
  const rows = await loadTenderExport(filters);
  const csv = tendersToCsv(rows.map((row) => ({
    name: row.name,
    buyer: row.buyer,
    stage: STAGE_LABEL[row.stage],
    assignee: row.assigneeName ?? "",
    value: moneyLabel(row.potentialValue, row.currency),
    submissionDeadline: dateLabel(row.submissionDeadline),
    clarificationDeadline: dateLabel(row.clarificationDeadline),
    awardDate: dateLabel(row.awardDate),
    updated: dateLabel(row.updatedAt),
    source: SOURCE_LABEL[row.sourceKind],
    outcome: row.outcomeNotes ?? "",
  })));
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": "attachment; filename=\"tenders.csv\"",
      "cache-control": "no-store",
    },
  });
}
