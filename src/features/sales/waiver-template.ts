"use server";

import { revalidatePath } from "next/cache";
import { messageFromError } from "@/lib/errors";
import { requireSalesUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function readBoltingWaiverTemplate() {
  const supabase = await createClient();
  const loaded = await supabase.rpc("bolting_waiver_template_read");
  if (loaded.error || !loaded.data || typeof loaded.data !== "object") return null;
  const row = loaded.data as { version?: number; body?: string };
  if (typeof row.body !== "string" || typeof row.version !== "number") return null;
  return { version: row.version, body: row.body };
}

export async function saveBoltingWaiverTemplate(body: string): Promise<{ ok: boolean; message: string; version?: number }> {
  await requireSalesUser();
  const supabase = await createClient();
  const saved = await supabase.rpc("bolting_waiver_template_save", { p_body: body });
  if (saved.error) return { ok: false, message: messageFromError(saved.error, "Could not save the waiver.") };
  const row = saved.data as { version?: number } | null;
  revalidatePath("/sales/quotes");
  return { ok: true, message: "Waiver saved.", version: row?.version };
}
