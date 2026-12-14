import type { PulseEmail } from "@/lib/email/send";
import { renderPulseEmail } from "@/lib/email/layout";
import { orderedAnswers } from "@/lib/installs/access-ui";
import { splitPersonName } from "@/lib/names";

export type NoticePerson = { name?: string | null; email?: string | null };

export type NoticeAudience = {
  customerName?: string | null;
  siteAddress?: string | null;
  startOn?: string | null;
  endOn?: string | null;
  sales?: NoticePerson | null;
  ops?: NoticePerson[] | null;
};

export type InstallNoticeKind = "booked" | "access_completed" | "requested";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Sales copy and an operations copy. Failures are the caller's to catch per message. */
export function noticesFor(input: {
  kind: InstallNoticeKind;
  installId: string;
  origin: string;
  audience: NoticeAudience;
  answers?: Record<string, unknown> | null;
  acceptedName?: string | null;
}): PulseEmail[] {
  const customer = oneLine(input.audience.customerName) || "this customer";
  const site = oneLine(input.audience.siteAddress);
  const when = formatInstallDates(input.audience.startOn, input.audience.endOn);
  const sales = person(input.audience.sales);
  const ops = uniquePeople(input.audience.ops);
  const emails: PulseEmail[] = [];

  if (input.kind === "requested") {
    const heading = `Install requested for ${customer}`;
    const facts = [
      when ? { label: when.includes(" to ") ? "Dates" : "Date", value: when } : null,
      site ? { label: "Site", value: site } : null,
    ].filter((fact): fact is { label: string; value: string } => fact != null);
    for (const recipient of ops) {
      emails.push(letter({ installId: input.installId, to: recipient.email, name: recipient.name, audience: "ops", origin: input.origin, installIdPath: input.installId, heading, facts, template: "install_requested_ops" }));
    }
    return emails;
  }

  if (input.kind === "booked") {
    const heading = `Your install for ${customer} is now booked!`;
    const facts = [
      when ? { label: when.includes(" to ") ? "Dates" : "Date", value: when } : null,
      site ? { label: "Site", value: site } : null,
    ].filter((fact): fact is { label: string; value: string } => fact != null);
    if (sales) emails.push(letter({ installId: input.installId, to: sales.email, name: sales.name, audience: "sales", origin: input.origin, installIdPath: input.installId, heading, facts, template: "install_booked_sales" }));
    for (const recipient of ops) {
      emails.push(letter({ installId: input.installId, to: recipient.email, name: recipient.name, audience: "ops", origin: input.origin, installIdPath: input.installId, heading, facts, template: "install_booked_ops" }));
    }
    return emails;
  }

  const heading = `Access form completed for ${customer}`;
  const facts = [
    input.acceptedName?.trim() ? { label: "Your name", value: oneLine(input.acceptedName) } : null,
    ...orderedAnswers(input.answers).map((row) => ({ label: row.label, value: row.text })),
  ].filter((fact): fact is { label: string; value: string } => fact != null && Boolean(fact.value));
  if (sales) emails.push(letter({ installId: input.installId, to: sales.email, name: sales.name, audience: "sales", origin: input.origin, installIdPath: input.installId, heading, facts, template: "access_completed_sales" }));
  for (const recipient of ops) {
    emails.push(letter({ installId: input.installId, to: recipient.email, name: recipient.name, audience: "ops", origin: input.origin, installIdPath: input.installId, heading, facts, template: "access_completed_ops" }));
  }
  return emails;
}

export async function deliverNotices(
  emails: PulseEmail[],
  deliver: (email: PulseEmail) => Promise<{ status: "logged" | "sent" | "failed" | "redirected" }>,
) {
  const results: { template: string; status: "logged" | "sent" | "failed" | "redirected" }[] = [];
  for (const email of emails) {
    try {
      const result = await deliver(email);
      results.push({ template: email.template, status: result.status });
    } catch {
      console.error("Install notification failed", email.template);
      results.push({ template: email.template, status: "failed" });
    }
  }
  return results;
}

export function formatInstallDates(startOn?: string | null, endOn?: string | null) {
  const start = formatDay(startOn);
  const end = formatDay(endOn);
  if (!start) return "";
  if (!end || end === start) return start;
  return `${start} to ${end}`;
}

function letter(input: {
  installId: string;
  to: string;
  name: string;
  audience: "sales" | "ops";
  origin: string;
  installIdPath: string;
  heading: string;
  facts: { label: string; value: string }[];
  template: string;
}): PulseEmail {
  const href = installHref(input.origin, input.installIdPath, input.audience);
  const first = splitPersonName(input.name).firstName;
  const rendered = renderPulseEmail({
    heading: input.heading,
    greeting: first ? `Hello ${first},` : "Hello,",
    facts: input.facts,
    button: href ? { label: "Open install", href } : undefined,
    signOff: ["Kind regards", "Jordan Fitness"],
  });
  return {
    to: input.to,
    subject: input.heading,
    template: input.template,
    installId: input.installId,
    text: rendered.text,
    html: rendered.html,
  };
}

function installHref(origin: string, installId: string, audience: "sales" | "ops") {
  const base = origin.trim().replace(/\/$/, "");
  if (!/^https?:\/\//i.test(base)) return "";
  const path = audience === "ops" ? `/operations/installs/${installId}` : `/sales/installs/${installId}`;
  return `${base}${path}`;
}

function person(value: NoticePerson | null | undefined) {
  const email = inbox(value?.email);
  if (!email) return null;
  return { email, name: oneLine(value?.name) };
}

function uniquePeople(values: NoticePerson[] | null | undefined) {
  const seen = new Set<string>();
  const people: { email: string; name: string }[] = [];
  for (const value of values ?? []) {
    const next = person(value);
    if (!next || seen.has(next.email)) continue;
    seen.add(next.email);
    people.push(next);
  }
  return people;
}

function inbox(value: string | null | undefined) {
  const email = value?.trim().toLowerCase() ?? "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "";
  return email;
}

function oneLine(value: string | null | undefined) {
  return (value ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

function formatDay(value?: string | null) {
  const day = value?.slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  return DAY.format(new Date(`${day}T12:00:00Z`));
}
