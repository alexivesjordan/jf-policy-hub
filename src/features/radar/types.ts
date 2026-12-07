export const RADAR_SOURCES = ["find-a-tender", "contracts-finder", "planit"] as const;
export type RadarSource = (typeof RADAR_SOURCES)[number];

export const OPPORTUNITY_TYPES = ["tender", "planning"] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const RADAR_STATUSES = ["new", "worth_pursuing", "dismissed", "pushed_to_hubspot"] as const;
export type RadarStatus = (typeof RADAR_STATUSES)[number];

export const RADAR_KINDS = ["tender", "planning", "new_opening", "expansion", "new_development", "refurbishment"] as const;
export type RadarKind = (typeof RADAR_KINDS)[number];

export const PROJECT_STATUSES = [
  "signal",
  "planning_submitted",
  "planning_granted",
  "premises_secured",
  "fit_out",
  "opening_soon",
  "open",
  "tendering",
  "awarded",
  "unknown",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const OUTREACH_STATUSES = ["not_contacted", "contacted", "replied", "meeting", "quoted", "won", "lost"] as const;
export type OutreachStatus = (typeof OUTREACH_STATUSES)[number];

export type ValueBand = {
  label: string;
  min: number | null;
  max: number | null;
  points: number;
};

export type RadarScoringConfig = {
  keywords: string[];
  cpvCodes: string[];
  valueBands: ValueBand[];
  exclusions: string[];
  hubspotPipelineId: string;
  hubspotStageId: string;
  hubspotOwnerId: string;
  hubspotPortalId: string;
};

export type ParsedNotice = {
  source: RadarSource;
  noticeId: string;
  ocid: string | null;
  title: string;
  description: string;
  buyer: string;
  valueAmount: number | null;
  valueCurrency: string | null;
  deadline: string | null;
  expectedAwardDate: string | null;
  cpvCodes: string[];
  region: string | null;
  url: string;
  publishedAt: string | null;
  tags: string[];
  raw: unknown;
  opportunityType: OpportunityType;
  decisionStatus: string | null;
  decisionDate: string | null;
  lpa: string | null;
  siteAddress: string | null;
  postcode: string | null;
  applicant: string | null;
  agent: string | null;
  scopeSummary: string;
  facilityTypes: string[];
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  projectStatus?: string | null;
};

export type ScoreResult = {
  score: number;
  relevant: boolean;
  reasons: string[];
};

export type ReminderKind = "deadline_7" | "deadline_2" | "award";
