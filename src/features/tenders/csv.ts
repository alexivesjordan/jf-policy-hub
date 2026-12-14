export type CsvTender = {
  name: string;
  buyer: string;
  stage: string;
  assignee: string;
  value: string;
  submissionDeadline: string;
  clarificationDeadline: string;
  awardDate: string;
  updated: string;
  source: string;
  outcome: string;
};

function cell(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export function tendersToCsv(rows: CsvTender[]) {
  const header = [
    "Tender name",
    "Buyer",
    "Stage",
    "Assigned to",
    "Potential value",
    "Submission deadline",
    "Clarification deadline",
    "Award date",
    "Last updated",
    "Source",
    "Outcome notes",
  ];
  const lines = rows.map((row) => [
    row.name,
    row.buyer,
    row.stage,
    row.assignee,
    row.value,
    row.submissionDeadline,
    row.clarificationDeadline,
    row.awardDate,
    row.updated,
    row.source,
    row.outcome,
  ].map(cell).join(","));
  return `\uFEFF${[header.join(","), ...lines].join("\r\n")}\r\n`;
}
