import { groupedAnswers } from "@/lib/installs/access-ui";

/** Every submitted answer, stacked so a phone can read the full question. */
export function AccessAnswerSummary({
  name,
  answers,
}: {
  name?: string | null;
  answers?: Record<string, unknown> | null;
}) {
  const groups = groupedAnswers(answers);
  const shownName = name?.trim() ?? "";
  if (!shownName && groups.length === 0) return null;
  return (
    <div className="space-y-5 font-sans">
      {shownName ? (
        <div>
          <p className="text-sm text-grey">Your name</p>
          <p className="text-base font-semibold break-words">{shownName}</p>
        </div>
      ) : null}
      {groups.map((group) => (
        <section key={group.title} className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">{group.title}</h3>
          <dl className="space-y-3">
            {group.rows.map((row) => (
              <div key={row.key}>
                <dt className="text-sm text-grey">{row.label}</dt>
                <dd className="text-base font-semibold break-words">{row.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
