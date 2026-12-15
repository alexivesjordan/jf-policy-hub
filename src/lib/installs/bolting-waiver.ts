import { createHash } from "crypto";
import { renderPulseEmail } from "@/lib/email/layout";

export const WAIVER_PLACEHOLDER = `[PLACEHOLDER] Bolting-down waiver. The final Jordan Fitness waiver text will replace this.

Customer: {{customerName}}
Site: {{siteAddress}}
Order: {{orderNumber}}
Date: {{date}}`;

export function waiverBodyHash(body: string) {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

/** Fills the four merge fields. Any other text, including the placeholder line, is left as stored. */
export function renderWaiverBody(
  template: string,
  fields: { customerName: string; siteAddress: string; orderNumber: string; date: string },
) {
  const values: Record<string, string> = {
    customerName: fields.customerName.trim() || "—",
    siteAddress: fields.siteAddress.trim() || "—",
    orderNumber: fields.orderNumber.trim() || "—",
    date: fields.date.trim() || "—",
  };
  return template.replace(/\{\{(customerName|siteAddress|orderNumber|date)\}\}/g, (_match, key: string) => values[key] ?? "—");
}

export function waiverDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(now);
}

export function waiverLetter(input: {
  customerName: string;
  siteAddress: string;
  orderNumber: string;
  url: string;
}) {
  const letter = renderPulseEmail({
    heading: "Bolting-down waiver",
    greeting: input.customerName.trim() ? `Hello ${input.customerName.trim()}` : "Hello",
    paragraphs: ["Please read and sign the bolting-down waiver for this install."],
    facts: [
      { label: "Customer", value: input.customerName.trim() || "—" },
      { label: "Site", value: input.siteAddress.trim() || "—" },
      { label: "Order", value: input.orderNumber.trim() || "—" },
    ],
    button: { label: "Sign the waiver", href: input.url },
    signOff: ["Jordan Fitness"],
  });
  return {
    subject: `Bolting-down waiver · ${input.orderNumber.trim() || "Install"}`,
    text: letter.text,
    html: letter.html,
  };
}

export type WaiverView = {
  status: string | null;
  kitBolted: boolean | null;
  signedAt?: string | null;
  signerName?: string | null;
  sentAt?: string | null;
  sentTo?: string | null;
  detail?: string | null;
  contactEmail?: string | null;
  version?: number | null;
  documentPath?: string | null;
};

function ukDate(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  if (!match) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/** Staff label. Signed includes the date and the name. */
export function waiverStatusText(row: WaiverView) {
  if (row.status === "not_required") return "Not required";
  if (row.status === "sent") return "Sent";
  if (row.status === "signed") {
    return ["Signed", ukDate(row.signedAt), row.signerName?.trim() || ""].filter(Boolean).join(" · ");
  }
  if (row.status === "not_sent") return row.contactEmail?.trim() ? "Not sent" : "Not sent (no email)";
  return "";
}
