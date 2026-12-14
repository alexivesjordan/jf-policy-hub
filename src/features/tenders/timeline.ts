import { asDay, relativeWhen } from "@/features/tenders/dates";

export type TimelineFact = {
  label: string;
  date: string;
  relative: string | null;
};

export type TimelineStep = {
  key: string;
  tone: "pipeline" | "tender" | "award";
  title: string;
  noticeTitle: string | null;
  href: string | null;
  current: boolean;
  facts: TimelineFact[];
};

export type TimelineNotice = {
  title: string;
  href: string | null;
  tags: string[];
  published: string | null;
  clarification: string | null;
  close: string | null;
  award: string | null;
  start: string | null;
  expiry: string | null;
  current: boolean;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function list(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function dayOf(value: unknown) {
  return typeof value === "string" ? asDay(value) : null;
}

/** Dates that are actually present on a stored OCDS release. Missing keys stay empty. */
export function datesFromOcds(raw: unknown) {
  const release = record(raw);
  if (release.truncated === true) {
    return { tags: [] as string[], published: null, clarification: null, close: null, award: null, start: null, expiry: null };
  }
  const tender = record(release.tender);
  const tags = list(release.tag).flatMap((tag) => (typeof tag === "string" && tag.trim() ? [tag.trim().toLowerCase()] : []));
  const awards = list(release.awards).map(record);
  const awardContract = record(awards[0]?.contractPeriod);
  const contract = record(tender.contractPeriod);
  return {
    tags,
    published: dayOf(release.date) ?? dayOf(record(tender.tenderPeriod).startDate),
    clarification: dayOf(record(tender.enquiryPeriod).endDate),
    close: dayOf(record(tender.tenderPeriod).endDate),
    award: dayOf(awards[0]?.date) ?? dayOf(record(tender.awardPeriod).startDate),
    start: dayOf(contract.startDate) ?? dayOf(awardContract.startDate),
    expiry: dayOf(contract.endDate) ?? dayOf(awardContract.endDate),
  };
}

export function noticeFromRadar(input: {
  title: string;
  url: string | null;
  publishedAt: string | null;
  deadline: string | null;
  expectedAwardDate: string | null;
  raw: unknown;
  current: boolean;
}): TimelineNotice {
  const raw = datesFromOcds(input.raw);
  const tags = raw.tags.length ? raw.tags : ["tender"];
  return {
    title: input.title,
    href: input.url,
    tags,
    published: asDay(input.publishedAt) ?? raw.published,
    clarification: raw.clarification,
    close: asDay(input.deadline) ?? raw.close,
    award: asDay(input.expectedAwardDate) ?? raw.award,
    start: raw.start,
    expiry: raw.expiry,
    current: input.current,
  };
}

export function manualNotice(input: {
  name: string;
  href: string | null;
  clarification: string | null;
  submission: string | null;
  award: string | null;
  start: string | null;
  expiry: string | null;
}): TimelineNotice {
  return {
    title: input.name,
    href: input.href,
    tags: ["tender"],
    published: null,
    clarification: asDay(input.clarification),
    close: asDay(input.submission),
    award: asDay(input.award),
    start: asDay(input.start),
    expiry: asDay(input.expiry),
    current: true,
  };
}

function fact(label: string, date: string | null, today: string, withRelative = false): TimelineFact | null {
  if (!date) return null;
  return { label, date, relative: withRelative ? relativeWhen(today, date) : null };
}

function latestPublished(notices: TimelineNotice[]) {
  return notices.map((notice) => notice.published).filter((day): day is string => Boolean(day)).sort().at(-1) ?? null;
}

export function buildTimeline(notices: TimelineNotice[], today: string): TimelineStep[] {
  const latest = latestPublished(notices);
  const several = notices.length > 1;
  const steps: TimelineStep[] = [];
  notices.forEach((notice, index) => {
    const tags = new Set(notice.tags);
    const pipeline = tags.has("planning") || tags.has("pipeline");
    const tender = tags.has("tender") || (!pipeline && !tags.has("award"));
    const award = tags.has("award") || Boolean(notice.award || notice.start || notice.expiry);
    if (pipeline) {
      const facts = [
        fact("Published", notice.published, today),
        latest && latest !== notice.published ? fact("Latest notice", latest, today) : null,
        fact("Deadline", notice.close, today),
      ].filter((item): item is TimelineFact => item != null);
      if (facts.length) {
        steps.push({
          key: `pipeline-${index}`,
          tone: "pipeline",
          title: "Pipeline notice",
          noticeTitle: notice.title,
          href: notice.href,
          current: several && notice.current,
          facts,
        });
      }
    }
    if (tender) {
      const facts = [
        fact("Published", notice.published, today),
        !pipeline && latest && latest !== notice.published ? fact("Latest notice", latest, today) : null,
        fact("Clarification", notice.clarification, today),
        fact("Close", notice.close, today),
      ].filter((item): item is TimelineFact => item != null);
      if (facts.length) {
        const closed = notice.close != null && notice.close < today;
        steps.push({
          key: `tender-${index}`,
          tone: "tender",
          title: notice.close ? (closed ? "Closed tender" : "Open tender") : "Tender",
          noticeTitle: notice.title,
          href: notice.href,
          current: several && notice.current,
          facts,
        });
      }
    }
    if (award && (notice.award || notice.start || notice.expiry)) {
      const facts = [
        fact("Award", notice.award, today),
        fact("Start", notice.start, today, true),
        fact("Expiry", notice.expiry, today, true),
      ].filter((item): item is TimelineFact => item != null);
      if (facts.length) {
        steps.push({
          key: `award-${index}`,
          tone: "award",
          title: "Awarded contract",
          noticeTitle: notice.title,
          href: notice.href,
          current: several && notice.current,
          facts,
        });
      }
    }
  });
  return steps;
}
