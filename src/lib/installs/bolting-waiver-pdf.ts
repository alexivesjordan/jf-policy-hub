import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

const A4 = [595.28, 841.89] as const;
const MARGIN = 48;

export type SignedWaiverPdf = {
  body: string;
  signerName: string;
  signedAt: string;
  ip: string;
  orderNumber: string;
  version: number;
};

function winAnsi(value: string) {
  return value
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replaceAll("’", "'")
    .replaceAll("“", '"')
    .replaceAll("”", '"')
    .replace(/[^\n\r\t\x20-\xFF]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const paragraph of winAnsi(text).split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && current) {
        lines.push(current);
        current = word;
      } else current = next;
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

export function waiverSignedStamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** The exact waiver text, plus the signature record. */
export async function buildBoltingWaiverPdf(input: SignedWaiverPdf) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Bolting-down waiver ${input.orderNumber}`.slice(0, 180));
  doc.setCreator("Jordan Pulse");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([...A4]);
  let y = A4[1] - MARGIN;
  const width = A4[0] - MARGIN * 2;
  const ink = rgb(0.07, 0.07, 0.07);

  const draw = (text: string, size: number, useBold = false) => {
    const face = useBold ? bold : font;
    for (const line of wrap(text, face, size, width)) {
      if (y < MARGIN + size) {
        page = doc.addPage([...A4]);
        y = A4[1] - MARGIN;
      }
      if (line) page.drawText(line, { x: MARGIN, y: y - size, size, font: face, color: ink });
      y -= size + 4;
    }
  };

  draw("Jordan Fitness", 11, true);
  draw("Bolting-down waiver", 18, true);
  y -= 8;
  draw(`Order ${input.orderNumber || "-"}`, 11, true);
  draw(`Version ${input.version}`, 11);
  y -= 8;
  draw(input.body, 11);
  y -= 12;
  draw(`Signed by ${input.signerName}`, 11, true);
  draw(waiverSignedStamp(input.signedAt), 11);
  draw(`IP ${input.ip || "-"}`, 11);
  return doc.save();
}
