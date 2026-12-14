import { connection } from "next/server";
import { requireRadarUser } from "@/features/radar/access";
import { mimeForName } from "@/features/tenders/library";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  await requireRadarUser();
  const { id } = await context.params;
  if (!UUID.test(id)) return new Response("That file is not available.", { status: 404 });
  const supabase = await createClient();
  const loaded = await supabase.from("bid_library_items").select("storage_path, file_name").eq("id", id).maybeSingle();
  const row = loaded.data as { storage_path?: string | null; file_name?: string | null } | null;
  if (loaded.error || !row?.storage_path) return new Response("That file is not available.", { status: 404 });
  const downloaded = await supabase.storage.from("bid-library").download(row.storage_path);
  if (downloaded.error || !downloaded.data) return new Response("That file is not available.", { status: 404 });
  const name = (row.file_name || "document").replace(/["\r\n]/g, "");
  return new Response(downloaded.data, {
    headers: {
      "content-type": mimeForName(name) ?? "application/octet-stream",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
