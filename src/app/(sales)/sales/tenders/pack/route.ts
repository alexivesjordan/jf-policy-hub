import { connection } from "next/server";
import { requireRadarUser } from "@/features/radar/access";
import { groupLabel } from "@/features/tenders/model";
import { safeStorageName } from "@/features/tenders/library";
import { currentLibraryFiles } from "@/features/tenders/queries";
import { zipStore, type ZipEntry } from "@/features/tenders/zip";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  await connection();
  await requireRadarUser();
  const items = await currentLibraryFiles();
  if (items.length === 0) {
    return new Response("No current documents.", {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const supabase = await createClient();
  const entries: ZipEntry[] = [];
  const notes: string[] = [];
  const used = new Set<string>();
  for (const item of items) {
    const folder = groupLabel(item.group).replaceAll("/", "-");
    if (item.linkUrl) notes.push(`${item.title}: ${item.linkUrl}`);
    if (!item.path) {
      if (!item.linkUrl) notes.push(`${item.title}: no file`);
      continue;
    }
    const downloaded = await supabase.storage.from("bid-library").download(item.path);
    if (downloaded.error || !downloaded.data) {
      notes.push(`${item.title}: file unavailable`);
      continue;
    }
    const base = safeStorageName(item.fileName || item.title);
    let name = `${folder}/${base}`;
    let n = 2;
    while (used.has(name)) {
      name = `${folder}/${n}-${base}`;
      n += 1;
    }
    used.add(name);
    entries.push({ name, data: new Uint8Array(await downloaded.data.arrayBuffer()) });
  }
  if (notes.length) entries.push({ name: "links.txt", data: new TextEncoder().encode(`${notes.join("\n")}\n`) });
  if (entries.length === 0) {
    return new Response("No current documents.", {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const bytes = zipStore(entries);
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": "attachment; filename=\"tender-pack.zip\"",
      "cache-control": "no-store",
    },
  });
}
