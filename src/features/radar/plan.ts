import { collapseByOcid, noticeKey, ocidKey } from "@/features/radar/dedupe";
import { shortHeadline } from "@/features/radar/headline";
import { storedPlace } from "@/features/radar/identity";
import { boundedPayload, KEPT_RELEASE_TAGS } from "@/features/radar/parse";
import { SCORE_VERSION, scoreOpportunity } from "@/features/radar/scoring";
import type { ParsedNotice, RadarScoringConfig } from "@/features/radar/types";

export type NoticeWrite = {
  source: ParsedNotice["source"];
  notice_id: string;
  ocid: string | null;
  title: string;
  buyer: string;
  value_amount: number | null;
  value_currency: string | null;
  deadline: string | null;
  expected_award_date: string | null;
  cpv_codes: string[];
  region: string | null;
  url: string;
  raw_payload: unknown;
  score: number;
  match_reasons: string[];
  published_at: string | null;
  description: string;
  opportunity_type: ParsedNotice["opportunityType"];
  decision_status: string | null;
  decision_date: string | null;
  lpa: string | null;
  site_address: string | null;
  postcode: string | null;
  applicant: string | null;
  agent: string | null;
  scope_summary: string;
  facility_types: string[];
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  headline: string;
  place: string | null;
  kind: string;
  project_status: string;
  expected_date: string | null;
  timing_text: string | null;
  est_value_low: number | null;
  est_value_high: number | null;
  signal_date: string | null;
  score_factors: unknown;
  score_version: typeof SCORE_VERSION;
  pre_market: boolean;
  screen_status?: "relevant" | "rejected";
  screen_relevant?: boolean;
  screen_fit_score?: number;
  screen_category?: string;
  screen_reason?: string;
  screen_model?: string;
  screened_at?: string;
};

const TENDER_TAGS = new Set(["tender", "tenderupdate", "tenderamendment"]);

export function noticeStaysOpen(tags: string[]) {
  return tags.some((tag) => (KEPT_RELEASE_TAGS as readonly string[]).includes(tag.toLowerCase()));
}

export function tenderDeadlinePassed(notice: { tags: string[]; deadline: string | null }, now: Date) {
  if (!notice.deadline) return false;
  const tags = notice.tags.map((tag) => tag.toLowerCase());
  if (tags.some((tag) => tag === "award" || tag === "contract")) return false;
  if (!tags.some((tag) => TENDER_TAGS.has(tag))) return false;
  const deadline = new Date(notice.deadline);
  return Number.isFinite(deadline.valueOf()) && deadline.getTime() < now.getTime();
}

export function isPreMarketNotice(notice: { source: string; tags: string[]; title: string; description: string }) {
  if (notice.source === "planit") return false;
  const tags = notice.tags.map((tag) => tag.toLowerCase());
  if (tags.includes("planning") || tags.includes("planningupdate")) return true;
  const text = `${notice.title}\n${notice.description}`.toLowerCase();
  return text.includes("pre-market") || text.includes("preliminary market engagement");
}

export function planNoticeWrites(input: {
  notices: ParsedNotice[];
  existingKeys: Set<string>;
  existingOcids?: Map<string, string>;
  config: RadarScoringConfig;
  now?: Date;
}) {
  const writes: NoticeWrite[] = [];
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  const now = input.now ?? new Date();
  for (const group of collapseByOcid(input.notices)) {
    const incoming = group.notice;
    const storedId = incoming.ocid ? input.existingOcids?.get(ocidKey(incoming)) : undefined;
    const notice = storedId ? { ...incoming, noticeId: storedId } : incoming;
    const key = noticeKey(notice);
    const present = input.existingKeys.has(key) || input.existingKeys.has(noticeKey(incoming)) || Boolean(storedId);
    if (!noticeStaysOpen(notice.tags)) {
      skipped += 1;
      continue;
    }
    if (!group.canInsert && !present) {
      skipped += 1;
      continue;
    }
    if (tenderDeadlinePassed(notice, now)) {
      skipped += 1;
      continue;
    }
    const projectStatus = projectStatusFor(notice);
    const scored = scoreOpportunity(
      {
        title: notice.title,
        description: notice.description,
        buyer: notice.buyer,
        cpvCodes: notice.cpvCodes,
        valueAmount: notice.valueAmount,
        decisionStatus: notice.decisionStatus,
        projectStatus,
        expectedDate: notice.expectedAwardDate,
        deadline: notice.deadline,
        source: notice.source,
        contactName: notice.contactName,
        contactEmail: notice.contactEmail,
        contactPhone: notice.contactPhone,
      },
      input.config,
    );
    if (!scored.relevant && !present) {
      skipped += 1;
      continue;
    }
    writes.push({
      source: notice.source,
      notice_id: notice.noticeId,
      ocid: notice.ocid,
      title: notice.title,
      buyer: notice.buyer,
      value_amount: notice.valueAmount,
      value_currency: notice.valueCurrency,
      deadline: notice.deadline,
      expected_award_date: notice.expectedAwardDate,
      cpv_codes: notice.cpvCodes,
      region: notice.region,
      url: notice.url,
      raw_payload: boundedPayload(notice.raw),
      score: scored.score,
      match_reasons: scored.reasons,
      published_at: notice.publishedAt,
      description: notice.description,
      opportunity_type: notice.opportunityType,
      decision_status: notice.decisionStatus,
      decision_date: notice.decisionDate,
      lpa: notice.lpa,
      site_address: notice.siteAddress,
      postcode: notice.postcode,
      applicant: notice.applicant,
      agent: notice.agent,
      scope_summary: notice.scopeSummary,
      facility_types: notice.facilityTypes,
      contact_name: notice.contactName,
      contact_email: notice.contactEmail,
      contact_phone: notice.contactPhone,
      headline: shortHeadline({
        title: notice.title,
        description: notice.description,
        source: notice.source,
        place: notice.lpa,
      }),
      place: storedPlace(notice.siteAddress, notice.lpa),
      kind: notice.opportunityType === "planning" ? "planning" : "tender",
      project_status: projectStatus,
      expected_date: notice.deadline ? notice.deadline.slice(0, 10) : notice.expectedAwardDate,
      timing_text: timingText(notice, projectStatus),
      est_value_low: notice.valueAmount,
      est_value_high: notice.valueAmount,
      signal_date: notice.decisionDate ?? (notice.publishedAt ? notice.publishedAt.slice(0, 10) : null),
      score_factors: scored.factors,
      score_version: SCORE_VERSION,
      pre_market: isPreMarketNotice(notice),
    });
    if (present) updated += 1;
    else inserted += 1;
  }
  return { writes, inserted, updated, skipped };
}

function projectStatusFor(notice: ParsedNotice) {
  if (notice.projectStatus) return notice.projectStatus;
  if (notice.opportunityType === "planning") {
    if (notice.decisionStatus === "Permitted" || notice.decisionStatus === "Conditions") return "planning_granted";
    return "planning_submitted";
  }
  if (notice.tags.some((tag) => tag === "award" || tag === "contract")) return "awarded";
  return "tendering";
}

function timingText(notice: ParsedNotice, projectStatus: string) {
  if (notice.deadline) return `Deadline ${notice.deadline.slice(0, 10)}`;
  if (notice.decisionDate && projectStatus === "planning_granted") return `Granted ${notice.decisionDate}`;
  if (projectStatus === "planning_submitted") return "Planning submitted";
  return null;
}
