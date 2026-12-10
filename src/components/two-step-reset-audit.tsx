import { formatMemberTimestamp } from "@/lib/format";

export type TwoStepResetAuditRow = {
  id: string;
  created_at: string;
  actor_name: string;
  target_name: string;
  target_email: string;
  reason: string;
  result: string;
};

export function TwoStepResetAudit({ rows }: { rows: TwoStepResetAuditRow[] }) {
  if (rows.length === 0) return <p className="text-sm font-semibold text-ink">No resets yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-grey">
            <th className="py-2 pr-3 font-semibold">When</th>
            <th className="py-2 pr-3 font-semibold">Person</th>
            <th className="py-2 pr-3 font-semibold">By</th>
            <th className="py-2 pr-3 font-semibold">Reason</th>
            <th className="py-2 font-semibold">Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-line">
              <td className="py-3 pr-3 font-semibold">{formatMemberTimestamp(row.created_at)}</td>
              <td className="py-3 pr-3">
                <span className="font-semibold">{row.target_name || "Unknown"}</span>
                {row.target_email ? <span className="mt-1 block text-grey">{row.target_email}</span> : null}
              </td>
              <td className="py-3 pr-3">{row.actor_name || "Owner"}</td>
              <td className="py-3 pr-3">{row.reason}</td>
              <td className="py-3 font-semibold">{row.result === "cleared" ? "Cleared" : row.result}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
