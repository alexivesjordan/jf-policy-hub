export const OUTREACH_CHANNELS = [
  ["email", "Email"],
  ["linkedin", "LinkedIn"],
  ["call", "Call"],
  ["other", "Other"],
] as const;

export const OUTREACH_TEMPLATES = [
  {
    id: "intro",
    label: "Introduction",
    subject: "Fitness equipment for {{company}}",
    body: "Hello,\n\nWe supply and install gym equipment, and {{headline}} looks like a fit.\n\nI can send a layout if that would help.\n",
  },
  {
    id: "follow_up",
    label: "Follow-up",
    subject: "Following up on {{headline}}",
    body: "Hello,\n\nI am following up on {{headline}}. I can share a specification when you have a moment.\n",
  },
  {
    id: "meeting",
    label: "Meeting",
    subject: "A short call about {{headline}}",
    body: "Hello,\n\nCould we book 20 minutes to talk through {{headline}}?\n",
  },
] as const;

export function fillTemplate(id: string, context: { company: string; headline: string }) {
  const template = OUTREACH_TEMPLATES.find((item) => item.id === id);
  if (!template) return null;
  const company = context.company.trim() || "you";
  const headline = context.headline.trim() || "this project";
  return {
    subject: template.subject.replaceAll("{{company}}", company).replaceAll("{{headline}}", headline),
    body: template.body.replaceAll("{{company}}", company).replaceAll("{{headline}}", headline),
  };
}

export type LoggedOutreach = { channel: (typeof OUTREACH_CHANNELS)[number][0]; subject: string; body: string };

export function prepareLoggedOutreach(input: { channel: string; subject: string; body: string }): { ok: true; log: LoggedOutreach } | { ok: false; message: string } {
  const channel = OUTREACH_CHANNELS.find((item) => item[0] === input.channel)?.[0];
  if (!channel) return { ok: false, message: "Choose a channel." };
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (subject.length > 200) return { ok: false, message: "The subject is too long." };
  if (body.length < 1 || body.length > 8000) return { ok: false, message: "Write the message." };
  return { ok: true, log: { channel, subject, body } };
}
