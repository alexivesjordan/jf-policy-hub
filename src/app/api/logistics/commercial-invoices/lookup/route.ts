import { z } from "zod";
import { requireLogisticsApi } from "@/features/logistics/commercial-invoice/access";
import { clientError, stillAQuoteMessage } from "@/features/logistics/commercial-invoice/errors";
import { readSalesSkippingProducts, withLocalCustoms } from "@/features/logistics/commercial-invoice/load-sales";
import { customsFromRpc, ordersFromCin7 } from "@/features/logistics/commercial-invoice/prepare";
import { autofillBuyerTax, soleCustomer, type TradeDb } from "@/features/logistics/commercial-invoice/trade-details";
import { orderNotFoundMessage, parseOrderNumberInputs, type OrderNumberInput } from "@/features/logistics/commercial-invoice/rules";
import { connectedCin7Get } from "@/lib/cin7/client";
import type { Cin7Quote } from "@/lib/cin7/types";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({ orderNumbers: z.string().min(1).max(500) }).strict();

export async function POST(request: Request) {
  const gate = await requireLogisticsApi();
  if (gate.error) return Response.json({ error: gate.error }, { status: gate.status });
  const get = connectedCin7Get({ maxWaitMs: 2_000 });
  if (!get) return Response.json({ error: "Cin7 is not available." }, { status: 503 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter valid order numbers." }, { status: 400 });
  let inputs: OrderNumberInput[];
  try { inputs = parseOrderNumberInputs(parsed.data.orderNumbers); }
  catch (error) { return Response.json({ error: clientError(error, "Enter valid order numbers.") }, { status: 400 }); }

  let quotes: Cin7Quote[];
  try {
    const sales = await readSalesSkippingProducts(inputs.map((entry) => entry.orderNumber), get);
    quotes = sales.map((sale, index) => {
      const entry = inputs[index]!;
      if (!sale) throw new Error(orderNotFoundMessage(entry.typed, entry.orderNumber));
      if (sale.quoteOnly || sale.usedQuoteLines) throw new Error(stillAQuoteMessage(entry.orderNumber));
      if (!sale.currency) throw new Error(entry.orderNumber + " has no currency.");
      if (!sale.buyerAddress) throw new Error(entry.orderNumber + " has no buyer address.");
      if (!sale.destinationCountry) throw new Error(entry.orderNumber + " has no destination country in Cin7.");
      return sale;
    });
  } catch (error) {
    const message = clientError(error, "Cin7 lookup failed.");
    return Response.json({ error: message }, { status: message.startsWith("Could not find") ? 404 : 422 });
  }

  const skus = quotes.flatMap((sale) => sale.lines.map((line) => line.sku).filter((sku): sku is string => Boolean(sku)));
  const supabase = await createClient();
  const customs = await supabase.rpc("logistics_product_customs", { p_skus: skus });
  if (customs.error) return Response.json({ error: "Could not load product customs." }, { status: 422 });
  try {
    quotes = await withLocalCustoms(quotes, customsFromRpc(customs.data), get);
  } catch (error) {
    const message = clientError(error, "Cin7 lookup failed.");
    return Response.json({ error: message }, { status: 422 });
  }
  // Issued history is not subtracted. A regeneration, and a second look at an
  // order that already has an invoice, must show the Cin7 ordered quantity.
  const customsRows = customsFromRpc(customs.data);
  const orders = ordersFromCin7(quotes, customsRows, []);
  const customerName = orders[0]?.buyer.name ?? "";
  if (customerName && orders[0]) {
    const history = await supabase.schema("logistics").from("commercial_invoices")
      .select("buyer")
      .eq("status", "issued")
      .filter("buyer->>name", "eq", customerName)
      .order("issued_at", { ascending: false })
      .limit(5);
    const customer = soleCustomer(quotes);
    const saved = customer
      ? await (supabase as unknown as TradeDb).schema("logistics").from("customer_trade_details")
        .select("vat_number, eori_number")
        .eq("cin7_customer_id", customer.id)
        .maybeSingle()
      : null;
    const prior = !history.error && Array.isArray(history.data)
      ? history.data.map((row) => {
        const buyer = row.buyer as { name?: string; vat?: string; eori?: string } | null;
        return { name: buyer?.name, vat: buyer?.vat, eori: buyer?.eori };
      })
      : [];
    const remembered = autofillBuyerTax({
      customerName,
      cin7Vat: orders[0].buyer.vat,
      saved: saved && !saved.error && saved.data
        ? { vat: saved.data.vat_number, eori: saved.data.eori_number }
        : null,
      history: prior,
    });
    orders[0].buyer = { ...orders[0].buyer, vat: remembered.vat, eori: remembered.eori };
  }
  return Response.json({ orders }, { headers: { "Cache-Control": "no-store" } });
}
