export type PulseEmailContent = {
  heading: string;
  greeting?: string;
  paragraphs?: string[];
  lines?: string[];
  facts?: { label: string; value: string }[];
  button?: { label: string; href: string };
  closing?: string;
  signOff?: string[];
};

/** Shared Pulse letter. The customer access form uses this, and so do internal notices. */
export function renderPulseEmail(input: PulseEmailContent) {
  const button = safeButton(input.button);
  const paragraphs = (input.paragraphs ?? []).map((line) => line.trim()).filter(Boolean);
  const lines = (input.lines ?? []).map((line) => line.trim()).filter(Boolean);
  const facts = (input.facts ?? []).filter((fact) => fact.label.trim() && fact.value.trim());
  const signOff = (input.signOff ?? []).map((line) => line.trim()).filter(Boolean);
  const closing = input.closing?.trim() ?? "";
  const greeting = input.greeting?.trim() ?? "";

  const textBlocks = [
    greeting,
    ...paragraphs,
    lines.length ? lines.join("\n") : "",
    facts.length ? facts.map((fact) => `${fact.label}: ${fact.value}`).join("\n") : "",
    button ? `${button.label}: ${button.href}` : "",
    closing,
    signOff.length ? signOff.join("\n") : "",
  ].filter(Boolean);

  const htmlFacts = facts
    .map(
      (fact) =>
        `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#111111;"><span style="color:#525252;">${escapeHtml(fact.label)}</span><br>${escapeHtml(fact.value)}</p>`,
    )
    .join("");
  const htmlLines = lines
    .map((line) => `<p style="margin:0 0 4px;font-size:16px;line-height:1.5;color:#111111;">${escapeHtml(line)}</p>`)
    .join("");
  const htmlButton = button
    ? `<a href="${escapeHtml(button.href)}" style="display:block;margin:20px 0;padding:14px 18px;background:#ce0037;color:#ffffff;text-align:center;text-decoration:none;border-radius:999px;font-size:16px;font-weight:600;">${escapeHtml(button.label)}</a>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en-GB">
<body style="margin:0;padding:0;background:#f6f6f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f6f6;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;">
          <tr>
            <td style="padding:28px 24px 8px;font-family:Segoe UI,Helvetica,Arial,sans-serif;">
              <p style="margin:0;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#525252;">Jordan Fitness</p>
              <h1 style="margin:8px 0 0;font-size:28px;line-height:1.2;font-weight:600;color:#111111;">${escapeHtml(input.heading)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 24px 28px;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#111111;">
              ${greeting ? `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;">${escapeHtml(greeting)}</p>` : ""}
              ${paragraphs.map((line) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;">${escapeHtml(line)}</p>`).join("")}
              ${htmlLines}
              ${htmlFacts}
              ${htmlButton}
              ${closing ? `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;">${escapeHtml(closing)}</p>` : ""}
              ${signOff.length ? `<p style="margin:0;font-size:16px;line-height:1.5;">${signOff.map((line) => escapeHtml(line)).join("<br>")}</p>` : ""}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { text: textBlocks.join("\n\n"), html };
}

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function safeButton(button: PulseEmailContent["button"]) {
  if (!button) return null;
  const href = button.href.trim();
  const label = button.label.trim();
  if (!label || !/^https?:\/\//i.test(href)) return null;
  return { label, href };
}
