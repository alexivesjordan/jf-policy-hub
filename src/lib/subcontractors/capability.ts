import { isUkWide, regionForPostcode, regionsNamed, ukPostcodeArea, type UkRegion } from "@/lib/pricer/regions";
import { CHECK_EMAILS } from "@/lib/subcontractors/seed-data";

export type SubcontractorStatus = "active" | "preferred" | "on_hold" | "inactive";

export type InsuranceDoc = {
  id: string;
  fileId: string;
  expiresOn: string;
  label: string | null;
  bucket?: string | null;
  path?: string | null;
  url?: string | null;
};

export type SubcontractorRecord = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  emails: string[];
  regions: string[];
  jobTypes: string[];
  maxCrew: number | null;
  status: SubcontractorStatus;
  notes: string | null;
  insurance: InsuranceDoc[];
};

export type QuoteNeed = {
  postcode: string;
  jobTypes: string[];
  crew: number | null;
  today: string;
};

export type QuoteChoice = SubcontractorRecord & {
  insuranceInDate: boolean;
  checkEmail: boolean;
  selectable: boolean;
  preselected: boolean;
  reason: string | null;
};

export function insuranceInDate(documents: { expiresOn: string }[], today: string) {
  return documents.some((doc) => /^\d{4}-\d{2}-\d{2}/.test(doc.expiresOn) && doc.expiresOn.slice(0, 10) >= today);
}

export function addressNeedsCheck(email: string) {
  const value = email.trim().toLowerCase();
  if (!value) return false;
  if ((CHECK_EMAILS as readonly string[]).includes(value)) return true;
  return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function emailNeedsCheck(emails: readonly string[]) {
  return emails.some((email) => addressNeedsCheck(email));
}

/** Addresses that can be mailed. A flagged address stays out until it is edited. */
export function deliverableEmails(emails: readonly string[]) {
  return emails.map((email) => email.trim()).filter((email) => email && !addressNeedsCheck(email));
}

/** A blank region list means the sheet stated no limit, so UK postcodes match and Ireland does not. */
export function coversRegion(regions: readonly string[], postcode: string) {
  const region = regionForPostcode(postcode);
  if (!region) return false;
  const named = regionsNamed(regions);
  if (region === "ireland") return named.has("ireland");
  if (isUkWide(regions)) return true;
  return named.has(region);
}

export function explicitRegionMatch(regions: readonly string[], postcode: string) {
  const region = regionForPostcode(postcode);
  if (!region) return false;
  return regionsNamed(regions).has(region);
}

export function coversJobTypes(offered: readonly string[], required: readonly string[]) {
  const has = new Set(offered.map((type) => type.trim().toLowerCase()).filter(Boolean));
  return required.every((type) => has.has(type.trim().toLowerCase()));
}

export function jobTypesForKit(lines: { category?: string | null; description?: string | null }[]) {
  const types = ["install"];
  const blob = lines.map((line) => `${line.category ?? ""} ${line.description ?? ""}`).join("\n");
  if (/\bfloor|\btiles?\b|matting|platform insert/i.test(blob)) types.push("flooring");
  return types;
}

export const INSURANCE_WARNING = "No in-date insurance on file";

export function selectionGate(row: Pick<SubcontractorRecord, "status" | "emails" | "insurance">, today: string) {
  if (row.status === "inactive") return { ok: false as const, reason: "Inactive" };
  if (deliverableEmails(row.emails).length === 0) {
    return { ok: false as const, reason: emailNeedsCheck(row.emails) ? "Check email" : "No email" };
  }
  if (!insuranceInDate(row.insurance, today)) return { ok: true as const, reason: INSURANCE_WARNING };
  return { ok: true as const, reason: null };
}

/** Someone already on this quoting install cannot be picked again. */
export function markAlreadyEmailed(choices: readonly QuoteChoice[], emailedIds: readonly string[]): QuoteChoice[] {
  const taken = new Set(emailedIds);
  return choices.map((choice) => taken.has(choice.id)
    ? { ...choice, selectable: false, preselected: false, reason: "Already emailed" }
    : choice);
}

export function rankSubcontractors(rows: readonly SubcontractorRecord[], need: QuoteNeed): QuoteChoice[] {
  const ranked = rows.map((row) => {
    const gate = selectionGate(row, need.today);
    const checkEmail = emailNeedsCheck(row.emails);
    const insured = insuranceInDate(row.insurance, need.today);
    let reason = gate.reason;
    let capable = gate.ok && (row.status === "active" || row.status === "preferred");
    if (capable && !coversJobTypes(row.jobTypes, need.jobTypes)) {
      capable = false;
      reason = "Does not cover this job";
    } else if (capable && !coversRegion(row.regions, need.postcode)) {
      capable = false;
      reason = "Outside the area";
    } else if (capable && row.maxCrew != null && need.crew != null && need.crew > row.maxCrew) {
      capable = false;
      reason = `Up to ${row.maxCrew}`;
    } else if (gate.ok && row.status === "on_hold") {
      reason = "On hold";
    }
    const specialist = capable && row.status === "preferred" && explicitRegionMatch(row.regions, need.postcode);
    return {
      ...row,
      insuranceInDate: insured,
      checkEmail,
      selectable: gate.ok,
      capable,
      specialist,
      reason,
    };
  });
  const preferredSpecialists = ranked.some((choice) => choice.specialist);
  return ranked
    .sort((left, right) => Number(right.specialist) - Number(left.specialist) || left.name.localeCompare(right.name, "en-GB"))
    .map(({ capable, specialist, ...choice }) => {
      const preselected = preferredSpecialists
        ? specialist
        : capable && choice.status === "preferred" && (isUkWide(choice.regions) || specialist);
      const blocked = choice.reason && choice.reason !== INSURANCE_WARNING ? choice.reason : null;
      return {
        ...choice,
        preselected,
        reason: preselected ? null : blocked,
      };
    });
}

export function postcodeArea(postcode: string): { kind: "ireland" | "scotland" | "west_country" | "uk" | ""; area: string; region: UkRegion | "" } {
  const region = regionForPostcode(postcode);
  const area = ukPostcodeArea(postcode);
  if (!region) return { kind: "", area: "", region: "" };
  if (region === "ireland") return { kind: "ireland", area: area || postcode.toUpperCase().replace(/\s+/g, "").slice(0, 3), region };
  if (region === "scotland") return { kind: "scotland", area, region };
  if (region === "south_west") return { kind: "west_country", area, region };
  return { kind: "uk", area, region };
}
