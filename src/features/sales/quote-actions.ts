"use server";

import { revalidatePath } from "next/cache";
import { requireSalesUser } from "@/lib/auth";
import { messageFromError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const ID = /^[0-9a-f-]{36}$/i;

export async function deleteQuote(quoteId: string): Promise<{ ok: boolean; message: string }> {
  await requireSalesUser();
  if (!ID.test(quoteId)) return { ok: false, message: "That quote was not found." };
  const supabase = await createClient();
  const deleted = await supabase.rpc("sales_quote_delete", { p_id: quoteId });
  if (deleted.error) return { ok: false, message: messageFromError(deleted.error, "Could not delete that quote.") };
  revalidatePath("/sales/quotes");
  return { ok: true, message: "" };
}
