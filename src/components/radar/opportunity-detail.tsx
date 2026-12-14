import Link from "next/link";
import { CompanyTab } from "@/components/radar/company-tab";
import { DetailRail } from "@/components/radar/detail-rail";
import { EquipmentTab, OutreachTab, ResearchTab } from "@/components/radar/research-tabs";
import { SalesCard } from "@/components/radar/sales-card";
import { ScreenCard } from "@/components/radar/screen-card";
import { ScoreRing } from "@/components/radar/score-ring";
import { PageHeader } from "@/components/pulse/page-header";
import { presentFactor, summaryCopy } from "@/features/radar/copy";
import type { OpportunityDetail } from "@/features/radar/detail";
import { shortHeadline } from "@/features/radar/headline";
import { opportunityIdentity } from "@/features/radar/identity";
import {
  ACTIVITY_OPTIONS,
  KIND_OPTIONS,
  PROJECT_STATUS_OPTIONS,
  SOURCE_OPTIONS,
  moneyRange,
  optionLabel,
  shortDate,
} from "@/features/radar/labels";
import { cn } from "@/lib/utils";

const TABS = [
  ["overview", "Overview"],
  ["company", "Company"],
  ["equipment", "Equipment"],
  ["research", "Research"],
  ["outreach", "Outreach"],
  ["activity", "Activity"],
] as const;

export function OpportunityDetailView({
  item,
  tab,
  canEdit,
  owners,
  hubspotConnected,
  trackedId = null,
}: {
  item: OpportunityDetail;
  tab: string;
  canEdit: boolean;
  owners: { id: string; name: string }[];
  hubspotConnected: boolean;
  trackedId?: string | null;
}) {
  const current = TABS.some((item) => item[0] === tab) ? tab : "overview";
  const identity = opportunityIdentity({
    companyName: item.companyName,
    buyer: item.buyer,
    applicant: item.applicant,
    lpa: item.lpa,
    place: item.place,
    region: item.region,
    siteAddress: item.siteAddress,
    postcode: item.postcode,
  });
  const where = [identity.name, identity.location].filter(Boolean).join(" · ");
  const headline = item.source === "planit" || item.source === "planindex"
    ? shortHeadline({ title: item.title, description: item.description, source: item.source, place: item.place })
    : item.headline;
  const lost = item.factors.some((factor) => factor.key === "lost_site");
  return (
    <div className="min-w-0 space-y-6">
      <Link href="/sales/radar" className="hover-link text-sm font-semibold underline">Opportunities</Link>
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
        <PageHeader
          eyebrow={`${optionLabel(KIND_OPTIONS, item.kind)} · ${optionLabel(PROJECT_STATUS_OPTIONS, item.projectStatus)}`}
          title={headline}
          titleClassName="line-clamp-2"
          description={where}
        />
        </div>
        <ScoreRing score={item.score} />
      </div>
      {item.preMarket ? <p className="inline-flex rounded-full border border-line px-3 py-1 text-xs font-semibold">Pre-market</p> : null}
      {lost ? <p className="inline-flex rounded-full bg-red px-3 py-1 text-xs font-semibold text-white">Lost site</p> : null}
      {item.archivedAt ? <p className="text-sm font-semibold">Archived {shortDate(item.archivedAt)}</p> : null}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <ScreenCard item={item} canEdit={canEdit} />
          <nav className="grid w-full grid-cols-2 gap-1 sm:flex sm:flex-wrap sm:rounded-full sm:bg-muted sm:p-1" aria-label="Opportunity">
            {TABS.map(([value, label]) => (
              <Link
                key={value}
                href={`/sales/radar/${item.id}?tab=${value}`}
                className={cn(
                  "hover-tab inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-semibold sm:justify-start sm:px-4",
                  current === value ? "bg-primary text-primary-foreground" : "bg-muted text-foreground sm:bg-transparent",
                )}
                aria-current={current === value ? "page" : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          {current === "activity" ? <Activity item={item} /> : null}
          {current === "company" ? <CompanyTab item={item} canEdit={canEdit} /> : null}
          {current === "equipment" ? <EquipmentTab item={item} canEdit={canEdit} /> : null}
          {current === "research" ? <ResearchTab item={item} canEdit={canEdit} /> : null}
          {current === "outreach" ? <OutreachTab item={item} canEdit={canEdit} /> : null}
          {current === "overview" ? <Overview item={item} /> : null}
        </div>
        <aside className="min-w-0 space-y-4">
          <SalesCard item={item} canEdit={canEdit} owners={owners} hubspotConnected={hubspotConnected} trackedId={trackedId} />
          <DetailRail item={item} canEdit={canEdit} owners={owners} />
        </aside>
      </div>
    </div>
  );
}

function Overview({ item }: { item: OpportunityDetail }) {
  const headline = item.source === "planit" || item.source === "planindex"
    ? shortHeadline({ title: item.title, description: item.description, source: item.source, place: item.place })
    : item.headline;
  const summary = summaryCopy(headline, item.scopeSummary, item.description);
  const facts = [
    ["Timing", item.timingText || shortDate(item.expectedDate) || shortDate(item.deadline)],
    ["Value", [moneyRange(item.estValueLow, item.estValueHigh), item.valueBasis].filter(Boolean).join(" · ")],
    ["Source", optionLabel(SOURCE_OPTIONS, item.source)],
    ["Discovered", shortDate(item.discoveredAt)],
    ["Score", item.scoreVersion],
    ["Postcode", item.postcode],
  ].filter((fact) => fact[1]);
  return (
    <div className="space-y-4">
      <section className="w-full max-w-full space-y-3 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Why this score</h2>
        {item.factors.length ? (
          <ul className="divide-y divide-line">
            {item.factors.map((factor, index) => {
              const shown = presentFactor(factor);
              return (
              <li key={`${shown.key}-${index}`} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                <span className="min-w-0 break-words">
                  <span className="font-semibold">{shown.label}</span>
                  {shown.detail ? <span className="text-muted-foreground"> · {shown.detail}</span> : null}
                </span>
                <span className="font-mono tabular-nums">{shown.points > 0 ? `+${shown.points}` : shown.points}</span>
              </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No factors stored.</p>
        )}
      </section>
      {summary ? (
        <section className="space-y-2 rounded-3xl border border-line bg-card p-5">
          <h2 className="text-sm font-semibold">Summary</h2>
          <p className="text-sm leading-6">{summary}</p>
          {item.facilities.length ? <p className="text-sm text-muted-foreground">{item.facilities.join(", ")}</p> : null}
        </section>
      ) : null}
      <dl className="grid gap-3 rounded-3xl border border-line bg-card p-5 sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-sm">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="space-y-2 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold">Score history</h2>
        {item.history.length ? (
          <ul className="space-y-2 text-sm">
            {item.history.map((entry) => (
              <li key={entry.id} className="flex items-baseline justify-between gap-3">
                <span>{shortDate(entry.scoredAt)} · {entry.version}</span>
                <span className="font-mono tabular-nums">{entry.score}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No earlier scores.</p>
        )}
      </section>
      {item.url ? (
        <a href={item.url} target="_blank" rel="noreferrer" className="hover-link inline-flex min-h-11 items-center text-sm font-semibold underline">
          Notice
        </a>
      ) : null}
    </div>
  );
}

function Activity({ item }: { item: OpportunityDetail }) {
  if (!item.activity.length) return <p className="text-sm text-muted-foreground">No activity.</p>;
  return (
    <ol className="space-y-3">
      {item.activity.map((entry) => (
        <li key={entry.id} className="rounded-3xl border border-line bg-card px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {optionLabel(ACTIVITY_OPTIONS, entry.category)} · {shortDate(entry.createdAt) || "Today"}
          </p>
          <p className="mt-1 text-sm">{entry.summary}</p>
          {entry.actor ? <p className="mt-1 text-xs text-muted-foreground">{entry.actor}</p> : null}
        </li>
      ))}
    </ol>
  );
}
