import { requireLogisticsApi } from "@/features/logistics/commercial-invoice/access";
import { clientError, stillAQuoteMessage } from "@/features/logistics/commercial-invoice/errors";
import { readSalesSkippingProducts, withLocalCustoms } from "@/features/logistics/commercial-invoice/load-sales";
import { commercialInvoiceFileName, contentDisposition } from "@/features/logistics/commercial-invoice/filename";
import { renderCommercialInvoicePdf } from "@/features/logistics/commercial-invoice/pdf";
import { applyLineEdits, applyOptionalDdp, applyShipment, customsFromRpc, draftFromOrders, ordersFromCin7, withShipmentPence, type LineEdit } from "@/features/logistics/commercial-invoice/prepare";
import { previewBodySchema, schemaIssuePaths } from "@/features/logistics/commercial-invoice/shipment-input";
import { inspectPallets } from "@/features/logistics/commercial-invoice/pallets";
import { parseOrderNumbers, validateCommercialInvoice } from "@/features/logistics/commercial-invoice/rules";
import { matchCustomsStatement, prepareCustomsStatement, rulesFromRows } from "@/features/logistics/commercial-invoice/statements";
import { saveBuyerTrade } from "@/features/logistics/commercial-invoice/trade-details";
import { connectedCin7Get } from "@/lib/cin7/client";
import type { Cin7Getter } from "@/lib/cin7/read-sale";
import { createClient } from "@/lib/supabase/server";

const bodySchema = previewBodySchema;

async function loadQuotes(numbers: string[], get: Cin7Getter) {
  const sales = await readSalesSkippingProducts(numbers, get);
  return sales.map((sale, index) => {
    const number = numbers[index]!;
    if (!sale || !sale.currency || !sale.buyerAddress) throw new Error("Could not load " + number);
    if (sale.quoteOnly || sale.usedQuoteLines) throw new Error(stillAQuoteMessage(number));
    return sale;
  });
}

export async function POST(request: Request) {
  const gate = await requireLogisticsApi();
  if (gate.error) return Response.json({ error: gate.error }, { status: gate.status });
  const get = connectedCin7Get({ maxWaitMs: 2_000 });
  if (!get) return Response.json({ error: "Cin7 is not available." }, { status: 503 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "That invoice could not be read.", details: schemaIssuePaths(parsed.error) }, { status: 400 });
  let numbers: string[];
  try {
    numbers = parseOrderNumbers(parsed.data.orderNumbers.join(" "));
  } catch (error) {
    return Response.json({ error: clientError(error, "Enter valid order numbers.") }, { status: 400 });
  }
  try {
    const quotes = await loadQuotes(numbers, get);
    const edits = parsed.data.lines.map((line) => ({ ...line, orderNumber: line.orderNumber.trim().toUpperCase() }));
    const skus = quotes.flatMap((sale) => sale.lines.map((line) => line.sku).filter((sku): sku is string => Boolean(sku)));
    const supabase = await createClient();
    const customs = await supabase.rpc("logistics_product_customs", { p_skus: skus });
    if (customs.error) return Response.json({ error: "Could not load product customs." }, { status: 422 });
    const customsRows = customsFromRpc(customs.data);
    const loaded = await withLocalCustoms(quotes, customsRows, get);
    const orders = applyLineEdits(ordersFromCin7(loaded, customsRows, []), edits as LineEdit[]);
    const rules = rulesFromRows((await supabase.schema("logistics").from("customs_statement_rules").select("incoterm, destination_country, carrier, statement_text, extra_line, priority, active").eq("active", true)).data);
    const checked = inspectPallets(parsed.data.shipment?.palletLines ?? [], "preview");
    if (checked.problems.length) return Response.json({ error: "A dimension row is invalid.", details: checked.problems }, { status: 422 });
    const buyerVat = parsed.data.buyerVat ?? parsed.data.shipment?.buyerVat ?? "";
    const requestedId = parsed.data.shipment?.customsStatementId ?? "matched";
    const statement = prepareCustomsStatement({
      incoterm: parsed.data.incoterm,
      statementId: requestedId,
      buyerVat,
      text: requestedId === "matched"
        ? matchCustomsStatement(rules, { incoterm: parsed.data.incoterm, destinationCountry: parsed.data.destinationCountry, carrier: parsed.data.shipment?.courier ?? "" })
        : parsed.data.shipment?.customsStatementText ?? "",
    });
    let draft;
    try {
      draft = applyOptionalDdp(applyShipment(withShipmentPence(draftFromOrders(orders, parsed.data), orders, []), {
        ...parsed.data.shipment,
        palletLines: checked.pallets,
        customsStatementId: statement.id,
        customsStatementText: statement.text,
        buyerVat,
        buyerEori: parsed.data.buyerEori ?? parsed.data.shipment?.buyerEori,
        grossWeightKg: parsed.data.grossWeightKg,
      }), parsed.data);
    } catch (error) {
      return Response.json({ error: clientError(error, "Shipped quantity is invalid.") }, { status: 400 });
    }
    draft.reference = "PREVIEW";
    const errors = validateCommercialInvoice(draft);
    if (errors.length) return Response.json({ error: "Invoice requires review.", details: errors }, { status: 422 });
    const bytes = await renderCommercialInvoicePdf(draft);
    await saveBuyerTrade(supabase, loaded, { vat: draft.buyer.vat, eori: draft.buyer.eori });
    const filename = commercialInvoiceFileName({ buyer: draft.buyer.name, number: "PREVIEW", incoterm: draft.incoterm });
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(filename),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return Response.json({ error: clientError(error, "The PDF could not be generated.") }, { status: 422 });
  }
}
