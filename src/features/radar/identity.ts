function norm(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function same(left: string | null | undefined, right: string | null | undefined) {
  const a = norm(left);
  const b = norm(right);
  return a.length > 0 && a === b;
}

function distinct(values: (string | null | undefined)[]) {
  const kept: string[] = [];
  for (const value of values) {
    const text = value?.replace(/\s+/g, " ").trim();
    if (!text || kept.some((item) => same(item, text))) continue;
    kept.push(text);
  }
  return kept;
}

/** Address parts that are not just the planning authority. */
export function siteLine(address: string | null | undefined, lpa: string | null | undefined) {
  const raw = address?.replace(/\s+/g, " ").trim() ?? "";
  if (!raw) return null;
  const withoutPostcode = raw.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "").replace(/\s+,/g, ",").replace(/^[,\s]+|[,\s]+$/g, "").trim();
  const parts = withoutPostcode.split(",").map((part) => part.trim()).filter(Boolean);
  const kept = parts.filter((part) => !same(part, lpa));
  if (!kept.length) return null;
  return kept.join(", ");
}

/** Place stored on the row: the site, when it says more than the council name. */
export function storedPlace(address: string | null | undefined, lpa: string | null | undefined) {
  return siteLine(address, lpa)?.slice(0, 180) ?? (lpa?.trim() || null);
}

export type OpportunityIdentity = {
  companyName?: string | null;
  buyer?: string | null;
  applicant?: string | null;
  lpa?: string | null;
  place?: string | null;
  region?: string | null;
  siteAddress?: string | null;
  postcode?: string | null;
};

export function opportunityIdentity(input: OpportunityIdentity) {
  const authority = input.lpa?.trim() || "";
  const applicant = input.applicant?.trim() || "";
  const company = input.companyName?.trim() || "";
  const buyer = input.buyer?.trim() || "";
  const party = [applicant, company, buyer].find((name) => name && !same(name, authority) && !same(name, "unknown") && !same(name, "not published")) ?? "";
  const site = siteLine(input.siteAddress, authority);
  const place = input.place?.trim() && !same(input.place, authority) ? input.place.trim() : "";
  const name = party || site || place || input.postcode?.trim() || authority || "Unknown";
  const location = distinct([place, input.region, input.postcode]).filter((part) => !same(part, name) && !same(part, authority));
  return { name, location: location.join(", ") };
}
