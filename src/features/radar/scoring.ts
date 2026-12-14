import type { RadarScoringConfig, ScoreResult, ValueBand } from "@/features/radar/types";

const KEYWORD_EACH = 22;
const KEYWORD_CAP = 66;
export const SCORE_VERSION = "rules-v3" as const;

const FITNESS = "gym|fitness|leisure centre|leisure center|leisure";
const OTHER_USE = "dental|dentist|clinic|surgery|medical|office|retail|shop|dwelling|dwellinghouse|residential|house|flat|flats|restaurant|cafe|storage|warehouse|industrial|school conversion";

export type ScoreFactor = {
  key: string;
  label: string;
  value: string;
  points: number;
  reason: string;
};

export type ScoreInput = {
  title: string;
  description: string;
  buyer: string;
  cpvCodes: string[];
  valueAmount: number | null;
  decisionStatus?: string | null;
  projectStatus?: string | null;
  expectedDate?: string | null;
  deadline?: string | null;
  source?: string | null;
  sourceCount?: number;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  now?: Date;
};

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function keywordHits(text: string, keywords: string[]) {
  const hay = text.toLowerCase();
  const hits: string[] = [];
  const seen = new Set<string>();
  for (const keyword of keywords) {
    const needle = keyword.trim().toLowerCase();
    if (needle.length < 2 || seen.has(needle)) continue;
    const matched = needle.includes(" ")
      ? hay.includes(needle)
      : new RegExp(`\\b${escapeRegExp(needle)}\\b`, "i").test(hay);
    if (!matched) continue;
    seen.add(needle);
    hits.push(needle);
  }
  return hits;
}

export function significantCpv(digits: string) {
  if (digits.length < 2) return "";
  const stripped = digits.replace(/0+$/, "");
  return stripped.length >= 2 ? stripped : digits.slice(0, 2);
}

export function cpvStandsAlone(code: string) {
  return significantCpv(code.replace(/\D/g, "")) !== "454531";
}

export function matchingCpv(codes: string[], configured: string[]) {
  let conditional: string | null = null;
  for (const code of codes) {
    const leftDigits = code.replace(/\D/g, "");
    const left = significantCpv(leftDigits);
    if (left.length < 2) continue;
    for (const wanted of configured) {
      const rightDigits = wanted.replace(/\D/g, "");
      const right = significantCpv(rightDigits);
      if (right.length < 2) continue;
      if (!left.startsWith(right) && !right.startsWith(left)) continue;
      if (!cpvStandsAlone(leftDigits) || !cpvStandsAlone(rightDigits)) {
        conditional ??= rightDigits;
        continue;
      }
      return rightDigits;
    }
  }
  return conditional;
}

export function matchingBand(amount: number | null, bands: ValueBand[]) {
  if (amount == null || !Number.isFinite(amount)) return null;
  let best: ValueBand | null = null;
  for (const band of bands) {
    const min = band.min ?? 0;
    if (amount < min) continue;
    if (band.max != null && amount >= band.max) continue;
    if (!best || band.points > best.points) best = band;
  }
  return best;
}

function productTerm(text: string) {
  return /\b(flooring|rubber flooring|rigs?|racks?|dumbbells?|kettlebells?|sleds?|equipment|treadmills?|weights|cardio|machines?|suites?)\b/i.test(text);
}

export function lostSiteReason(text: string) {
  const hay = text.toLowerCase();
  if (new RegExp(`\\b(?:demolition|demolish)\\b[\\s\\S]{0,80}\\b(?:${FITNESS})\\b`).test(hay)) return "demolition of a gym";
  if (new RegExp(`\\b(?:${FITNESS})\\b[\\s\\S]{0,50}\\b(?:demolition|to be demolished)\\b`).test(hay)) return "demolition of a gym";
  if (new RegExp(`\\b(?:closure|closing)\\b[\\s\\S]{0,40}\\b(?:of\\s+)?(?:the\\s+)?(?:existing\\s+)?(?:${FITNESS})\\b`).test(hay)) return "closure of a gym";
  if (new RegExp(`\\b(?:${FITNESS})\\b[\\s\\S]{0,40}\\b(?:is closing|will close|has closed|closed)\\b`).test(hay)) return "closure of a gym";
  const change = /change of use\b[\s\S]{0,30}?\b(?:of|from)\b([\s\S]{0,160}?)\bto\b\s+(?:form\s+)?(?:an?\s+)?([^\n.]{0,80})/i.exec(hay);
  if (!change) return null;
  const from = change[1] ?? "";
  const to = change[2] ?? "";
  const fromFit = new RegExp(`\\b(?:${FITNESS})\\b`).test(from);
  const toFit = /\b(gym|fitness|leisure|padel|studio|health club|climbing|hyrox|crossfit)\b/.test(to);
  const toOther = new RegExp(`\\b(?:${OTHER_USE})\\b`).test(to) || !toFit;
  if (fromFit && toOther && !toFit) return "change of use from a gym";
  return null;
}

export function exclusionReason(text: string) {
  const hay = text.toLowerCase();
  const lost = lostSiteReason(hay);
  if (lost) return lost;
  if (/\bhome gym\b/.test(hay)) return "home gym";
  if (/\bancillary to (?:the |a )?dwelling\b/.test(hay)) return "ancillary to the dwelling";
  if (/\boutbuilding\b/.test(hay)) return "outbuilding";
  if (/\bgarage\b[\s\S]{0,40}\bgym\b/.test(hay)) return "garage gym";
  if (/\bhouseholder\b/.test(hay)) return "householder";
  if (/\b(?:barn|dwellinghouse|single dwelling)\b[\s\S]{0,160}\b(?:home gym|private gym|gymnasium|gym)\b/.test(hay) && !/\b(?:flats|apartments|leisure centre|leisure center)\b/.test(hay)) {
    return "private gym in a dwelling";
  }
  return null;
}

function penaltyReason(text: string) {
  const hay = text.toLowerCase();
  if (/discharge of conditions?/.test(hay)) return "discharge of conditions";
  if (/\bnon-material amendment\b|\bnma\b/.test(hay)) return "non-material amendment";
  if (/\badvertisement consent\b|\badvertisement\b/.test(hay)) return "advertisement";
  if (/\btree works\b|\btrees\b/.test(hay) && !/\bgym\b|\bfitness\b/.test(hay)) return "tree works";
  return null;
}

function statusFactor(status: string | null): ScoreFactor {
  const points = status === "premises_secured" || status === "fit_out"
    ? 25
    : status === "planning_granted" || status === "opening_soon" || status === "tendering"
      ? 20
      : status === "planning_submitted" || status === "awarded"
        ? 12
        : 6;
  return { key: "project_status", label: "Project status", value: status ?? "unknown", points, reason: status ?? "Status unknown" };
}

function daysUntil(value: string | null, now: Date) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  return (date.getTime() - now.getTime()) / 86_400_000;
}

function urgencyFactor(input: ScoreInput, now: Date): ScoreFactor {
  const deadlineDays = daysUntil(input.deadline ?? null, now);
  if (deadlineDays != null && deadlineDays >= 0 && deadlineDays < 7) {
    return { key: "urgency", label: "Urgency", value: "under 7 days", points: 8, reason: "Deadline under 7 days" };
  }
  const expectedDays = daysUntil(input.expectedDate ?? input.deadline ?? null, now);
  if (expectedDays == null) return { key: "urgency", label: "Urgency", value: "unknown", points: 5, reason: "Date unknown" };
  if (expectedDays <= 90) return { key: "urgency", label: "Urgency", value: "90 days", points: 20, reason: "Within 90 days" };
  if (expectedDays <= 180) return { key: "urgency", label: "Urgency", value: "180 days", points: 15, reason: "Within 180 days" };
  if (expectedDays <= 365) return { key: "urgency", label: "Urgency", value: "365 days", points: 10, reason: "Within a year" };
  return { key: "urgency", label: "Urgency", value: "later", points: 5, reason: "Beyond a year" };
}

export function squareFeet(text: string) {
  const match = text.match(/([\d,]{3,})\s*(?:sq\.?\s*ft|square feet|sqft)\b/i);
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value >= 500 && value <= 500_000 ? value : null;
}

function sizeFactor(amount: number | null, text: string): ScoreFactor {
  let high = amount;
  let value = high == null ? "unknown" : String(Math.round(high));
  if (high == null) {
    const feet = squareFeet(text);
    if (feet != null) {
      high = feet * 4.5;
      value = `${feet} sq ft`;
    }
  }
  const points = high == null ? 6 : high >= 100_000 ? 20 : high >= 50_000 ? 15 : high >= 20_000 ? 10 : 4;
  const reason = high == null ? "Value unknown" : high >= 100_000 ? "£100k or more" : high >= 50_000 ? "£50k or more" : high >= 20_000 ? "£20k or more" : "Under £20k";
  return { key: "size", label: "Size", value, points, reason };
}

function fitFactor(text: string): ScoreFactor {
  const hay = text.toLowerCase();
  if (/\bhome gym\b|\bancillary to (?:the |a )?dwelling\b/.test(hay)) {
    return { key: "customer_fit", label: "Customer fit", value: "home", points: 0, reason: "Home gym" };
  }
  if (/\b(hyrox|crossfit|functional fitness|independent gym|commercial gym)\b/.test(hay)) {
    return { key: "customer_fit", label: "Customer fit", value: "commercial", points: 15, reason: "Commercial or functional gym" };
  }
  if (/\bleisure (centre|center|trust)\b/.test(hay)) {
    return { key: "customer_fit", label: "Customer fit", value: "leisure trust", points: 12, reason: "Leisure trust" };
  }
  if (/\b(university|college|school|academy)\b/.test(hay)) {
    return { key: "customer_fit", label: "Customer fit", value: "education", points: 10, reason: "School or university sport" };
  }
  if (/\b(hotel|corporate)\b/.test(hay)) {
    return { key: "customer_fit", label: "Customer fit", value: "hospitality", points: 10, reason: "Hotel or corporate gym" };
  }
  if (/\b(residential|apartment|flats)\b[\s\S]{0,40}\bgym\b|\bamenity gym\b/.test(hay)) {
    return { key: "customer_fit", label: "Customer fit", value: "amenity", points: 6, reason: "Residential amenity gym" };
  }
  if (/\b(gym|fitness|padel|climbing|bouldering)\b/.test(hay)) {
    return { key: "customer_fit", label: "Customer fit", value: "gym", points: 12, reason: "Gym operator" };
  }
  return { key: "customer_fit", label: "Customer fit", value: "other", points: 6, reason: "Other" };
}

function sourceFactor(source: string | null, count: number): ScoreFactor {
  const base = source === "find-a-tender" || source === "contracts-finder" || source === "planit"
    ? 10
    : source === "operator-site"
      ? 8
      : source === "news"
        ? 6
        : 3;
  const extra = count >= 2 ? 2 : 0;
  const points = Math.min(10, base + extra);
  const reason = base === 10 ? "Official register" : base === 8 ? "Operator site" : base === 6 ? "News" : "Inference";
  return { key: "source_confidence", label: "Source confidence", value: source ?? "unknown", points, reason: extra ? `${reason}, more than one source` : reason };
}

function contactFactor(input: ScoreInput): ScoreFactor {
  const named = Boolean(input.contactName && input.contactName.trim());
  const direct = Boolean(input.contactEmail || input.contactPhone);
  if (named && direct) return { key: "decision_maker", label: "Decision-maker", value: "named route", points: 10, reason: "Named contact and a direct route" };
  if (named) return { key: "decision_maker", label: "Decision-maker", value: "named", points: 6, reason: "Named contact" };
  if (direct) return { key: "decision_maker", label: "Decision-maker", value: "generic", points: 3, reason: "Generic route" };
  return { key: "decision_maker", label: "Decision-maker", value: "none", points: 0, reason: "No contact" };
}

export function scoreOpportunity(input: ScoreInput, config: RadarScoringConfig): ScoreResult & { factors: ScoreFactor[]; version: typeof SCORE_VERSION } {
  const text = `${input.title}\n${input.description}\n${input.buyer}`.slice(0, 20_000);
  const hits = keywordHits(text, config.keywords);
  const cpv = matchingCpv(input.cpvCodes, config.cpvCodes);
  const cpvAlone = Boolean(cpv) && cpvStandsAlone(cpv);
  const excludedWord = keywordHits(text, config.exclusions);
  const equipment = productTerm(text) || cpvAlone;
  const knockedOut = excludedWord.length > 0 && !equipment;
  const hardExclude = exclusionReason(text);
  const lost = lostSiteReason(text);
  const relevant = !hardExclude && !knockedOut && (hits.length > 0 || cpvAlone);
  const band = relevant ? matchingBand(input.valueAmount, config.valueBands) : null;
  const reasons: string[] = [];
  if (lost) reasons.push(`Lost site: ${lost}`);
  else if (hardExclude) reasons.push(`Excluded: ${hardExclude}`);
  else if (knockedOut) reasons.push(`Excluded: ${excludedWord[0]}`);
  else {
    for (const hit of hits.slice(0, 6)) reasons.push(`Keyword: ${hit}`);
    if (cpv && (cpvAlone || hits.length > 0)) reasons.push(`CPV ${cpv}`);
    if (band) reasons.push(`Value in ${band.label}`);
  }
  const now = input.now ?? new Date();
  const factors: ScoreFactor[] = [];
  if (lost) factors.push({ key: "lost_site", label: "Lost site", value: lost, points: 0, reason: lost });
  else if (hardExclude) factors.push({ key: "customer_fit", label: "Customer fit", value: hardExclude, points: 0, reason: hardExclude });
  else if (relevant) {
    factors.push(
      statusFactor(input.projectStatus ?? null),
      urgencyFactor(input, now),
      sizeFactor(input.valueAmount, text),
      fitFactor(text),
      sourceFactor(input.source ?? null, input.sourceCount ?? 1),
      contactFactor(input),
    );
  }
  const penalty = penaltyReason(text);
  if (relevant && penalty) {
    factors.push({ key: "penalty", label: "Penalties", value: penalty, points: -30, reason: penalty });
    reasons.push(`Penalty: ${penalty}`);
  }
  const raw = factors.reduce((sum, factor) => sum + factor.points, 0);
  const score = relevant ? Math.max(0, Math.min(100, raw)) : 0;
  return { score, relevant: relevant && score > 0, reasons, factors, version: SCORE_VERSION };
}

export { KEYWORD_CAP, KEYWORD_EACH };
