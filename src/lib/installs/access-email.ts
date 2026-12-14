import { isCompanyEmail } from "@/lib/access";
import { renderPulseEmail } from "@/lib/email/layout";
import { splitPersonName } from "@/lib/names";
import { looksLikeUkPostcode, normaliseUkPostcode } from "@/lib/quotes/postcode";

export type AccessLetterInput = {
  contactName?: string | null;
  orderNumber?: string | null;
  postcode?: string | null;
  siteAddress?: string | null;
  repName?: string | null;
  repEmail?: string | null;
  url: string;
  reminder?: boolean;
};

const SALES_EMAIL = "sales@jordanfitness.co.uk";

export function accessFormSubject(reminder = false) {
  return reminder ? "Reminder: site access for your Jordan Fitness install" : "Site access for your Jordan Fitness install";
}

/** The access-form letter. A reminder uses the same letter, with one opening line. */
export function accessFormLetter(input: AccessLetterInput) {
  const firstName = splitPersonName(input.contactName).firstName;
  const orderNumber = clean(input.orderNumber);
  const postcode = installPostcode(input.postcode, input.siteAddress);
  const repName = clean(input.repName);
  const repEmail = clean(input.repEmail);
  const contactLine = repName && repEmail
    ? `If you have a question, contact ${repName} at ${repEmail}.`
    : repName
      ? `If you have a question, contact ${repName}.`
      : `If you have a question, contact Jordan Fitness at ${SALES_EMAIL}.`;
  const greeting = firstName ? `Hello ${firstName},` : "Hello,";
  const reminder = input.reminder
    ? "This is a reminder. We still need these details before the install."
    : "";
  const facts = [
    orderNumber ? `Order ${orderNumber}` : "",
    postcode ? `Install postcode ${postcode}` : "",
  ].filter(Boolean);

  const letter = renderPulseEmail({
    heading: "Site access",
    greeting,
    paragraphs: [
      reminder,
      "Before your Jordan Fitness install, we need a few site access details and some photos or a short video. That lets us plan the route in, so the day goes smoothly.",
      "It takes a few minutes. Please include photos of the access route, from where the lorry can stop through to the room.",
    ].filter(Boolean),
    lines: facts,
    button: { label: "Open the access form", href: input.url },
    closing: contactLine,
    signOff: ["Kind regards", repName || "Jordan Fitness", ...(repName ? ["Jordan Fitness"] : [])],
  });

  return {
    subject: accessFormSubject(input.reminder === true),
    text: letter.text,
    html: letter.html,
    replyTo: repEmail && isCompanyEmail(repEmail) ? repEmail : null,
  };
}

function installPostcode(postcode: string | null | undefined, siteAddress: string | null | undefined) {
  const given = clean(postcode);
  if (given && looksLikeUkPostcode(given)) return normaliseUkPostcode(given);
  const found = clean(siteAddress)?.toUpperCase().match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/);
  return found ? normaliseUkPostcode(found[0]) : "";
}

function clean(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return text || "";
}
