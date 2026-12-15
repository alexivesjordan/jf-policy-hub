import { splitPersonName } from "@/lib/names";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** 2026-12-18 becomes 18 December 2026. Anything else stays the placeholder. */
export function installDateForEmail(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((value ?? "").trim());
  if (!match) return "[install date]";
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return "[install date]";
  return `${Number(match[3])} ${month} ${match[1]}`;
}

export function accessEmailText(input: {
  customerName?: string | null;
  installDate?: string | null;
  repName?: string | null;
}) {
  const first = splitPersonName(input.customerName).firstName;
  const customer = first || "[Customer name]";
  const installDate = installDateForEmail(input.installDate);
  const rep = input.repName?.trim() || "[Rep name]";
  return [
    `Good morning ${customer},`,
    "",
    "I hope that you're well.",
    "",
    `Ahead of your installation on ${installDate}, please can you kindly complete and return the attached Install Access Form.`,
    "",
    "If you can kindly include the following information, and pictures / videos of the site for our Team.",
    "",
    "• Is the installation on the ground floor? If it is on the first floor or above, please confirm the floor level, the number of stairs or steps involved, and include photos where possible.",
    "• Is parking available on site? If so, approximately how far is it from the access point? Please also let me know whether parking is paid and if there are any access restrictions, such as one-way roads or height restrictions.",
    "• Is the main access point a single door, double door, or fire exit?",
    "• Does any of the equipment need to be bolted to the floor or walls?",
    "• Are there any additional site restrictions or requirements that we should be aware of, such as timed access, health, and safety requirements, or booking procedures?",
    "",
    "I look forward to hearing from you.",
    "",
    "Kind regards,",
    rep,
  ].join("\n");
}
