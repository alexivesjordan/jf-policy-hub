import { z } from "zod";
import { requireLogisticsApi } from "@/features/logistics/commercial-invoice/access";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  cin7CustomerId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
  vatNumber: z.string().max(80),
  eoriNumber: z.string().max(80),
}).strict();

function blank(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export async function POST(request: Request) {
  const gate = await requireLogisticsApi("edit");
  if (gate.error) return Response.json({ error: gate.error }, { status: gate.status });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "That customer could not be read." }, { status: 400 });
  const id = parsed.data.cin7CustomerId.toLowerCase();
  const supabase = await createClient();
  const saved = await supabase.schema("logistics").from("customer_trade_details")
    .update({
      vat_number: blank(parsed.data.vatNumber),
      eori_number: blank(parsed.data.eoriNumber),
    })
    .eq("cin7_customer_id", id)
    .select("cin7_customer_id");
  if (saved.error) return Response.json({ error: "That customer could not be saved." }, { status: 422 });
  if (!saved.data?.length) return Response.json({ error: "That customer could not be found." }, { status: 404 });
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
