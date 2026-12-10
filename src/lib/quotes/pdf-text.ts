import { extractTextItems } from "unpdf";

type TextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

const DELIVERY_LABEL = /^(delivery address|shipping address|ship to|deliver to):?$/i;
const CUSTOMER_LABEL = /^(customer|bill to|invoice to):?$/i;
const STOP_LABEL = /^(?:#|sku|notes:?|additional charges)$/i;

/** unpdf transfers the buffer it is given, so every read copies first. */
async function loadPages(bytes: Uint8Array): Promise<TextItem[][]> {
  const { items: pages } = await extractTextItems(Uint8Array.from(bytes));
  return pages as TextItem[][];
}

export type PdfAddressColumns = { customerLines: string[]; deliveryLines: string[] };

/** Address columns from a Cin7 sale PDF. Other columns on the same row are left out. */
export function addressColumnsFromPages(pages: TextItem[][]): PdfAddressColumns | null {
  for (const page of pages) {
    const delivery = page.filter((item) => DELIVERY_LABEL.test(item.str.trim())).sort((a, b) => b.y - a.y)[0];
    if (!delivery) continue;
    const customer = page.filter((item) => CUSTOMER_LABEL.test(item.str.trim()) && item.y > delivery.y).sort((a, b) => b.y - a.y)[0];
    const table = page.filter((item) => item.y < delivery.y - 4 && STOP_LABEL.test(item.str.trim())).map((item) => item.y);
    const stopY = table.length ? Math.max(...table) : delivery.y - 240;
    return {
      customerLines: customer ? columnLines(page, customer, delivery.y) : [],
      deliveryLines: columnLines(page, delivery, stopY),
    };
  }
  return null;
}

export async function pdfAddressColumns(bytes: Uint8Array): Promise<PdfAddressColumns | null> {
  return addressColumnsFromPages(await loadPages(bytes));
}

function columnLines(items: TextItem[], label: TextItem, stopY: number) {
  const right = label.x + 160;
  const body = items.filter((item) => item.str.trim() && item.y < label.y - 1 && item.y > stopY && item.x >= label.x - 4 && item.x < right);
  body.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x));
  const groups: TextItem[][] = [];
  for (const item of body) {
    const current = groups[groups.length - 1];
    const previous = current?.[current.length - 1];
    if (!current || !previous || Math.abs(previous.y - item.y) > 3) groups.push([item]);
    else current.push(item);
  }
  return groups
    .map((group) => group.map((item) => item.str).join(" ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function layoutTextFromPages(pages: TextItem[][]): string {
  return pages
    .map((page) => layoutPage(page))
    .filter((page) => page.length > 0)
    .join("\n");
}

/** One PDF read for the line layout and the address columns. */
export async function readPdfPages(bytes: Uint8Array): Promise<{ text: string; columns: PdfAddressColumns | null }> {
  const pages = await loadPages(bytes);
  return { text: layoutTextFromPages(pages), columns: addressColumnsFromPages(pages) };
}

/** Turn PDF text positions into lines, close to pdftotext -layout. */
export async function pdfBytesToLayoutText(bytes: Uint8Array): Promise<string> {
  return layoutTextFromPages(await loadPages(bytes));
}

function layoutPage(items: TextItem[]): string {
  const usable = items.filter((item) => item.str.trim().length > 0);
  usable.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x));
  const groups: TextItem[][] = [];
  for (const item of usable) {
    const current = groups[groups.length - 1];
    const previous = current?.[current.length - 1];
    if (!current || !previous || Math.abs(previous.y - item.y) > 3) groups.push([item]);
    else current.push(item);
  }
  return groups
    .map((group) => {
      const ordered = [...group].sort((a, b) => a.x - b.x);
      let text = "";
      let previous: TextItem | undefined;
      for (const part of ordered) {
        if (previous) {
          const gap = part.x - (previous.x + previous.width);
          if (gap > 1.5 && !text.endsWith(" ") && !part.str.startsWith(" ")) text += " ";
        }
        text += part.str;
        previous = part;
      }
      return text.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean)
    .join("\n");
}
