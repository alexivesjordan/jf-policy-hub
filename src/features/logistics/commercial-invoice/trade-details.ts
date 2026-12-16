import { buyerTaxFromHistory } from "./prepare";

const CIN7_CUSTOMER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type SavedTrade = { vat: string | null; eori: string | null };

export type TradeWrite = { vat: string | null; eori: string | null };

type TradeRow = { vat_number: string | null; eori_number: string | null };

type TradeResult<T> = { data: T; error: { message: string } | null };

/** The logistics table methods this feature calls. */
export type TradeDb = {
  schema(name: string): {
    from(table: string): {
      select(columns: string): {
        eq(column: string, value: string): {
          maybeSingle(): PromiseLike<TradeResult<TradeRow | null>>;
        };
      };
      insert(values: Record<string, unknown>): PromiseLike<TradeResult<null>>;
      update(values: Record<string, unknown>): {
        eq(column: string, value: string): PromiseLike<TradeResult<unknown>>;
      };
    };
  };
};

export function soleCustomer(quotes: { customerId?: string | null; customerName?: string | null }[]) {
  if (!quotes.length) return null;
  const ids = quotes.map((sale) => sale.customerId?.trim().toLowerCase() ?? "");
  if (ids.some((id) => !CIN7_CUSTOMER_ID.test(id)) || new Set(ids).size !== 1) return null;
  const name = quotes.map((sale) => sale.customerName?.trim() ?? "").find(Boolean) ?? "";
  return { id: ids[0]!, name: name.slice(0, 200) };
}

/** Saved VAT and EORI win. A blank saved field falls back to Cin7, then the last issued invoice. */
export function autofillBuyerTax(input: {
  customerName: string;
  cin7Vat: string;
  saved: SavedTrade | null;
  history: { name?: string | null; vat?: string | null; eori?: string | null }[];
}) {
  const prior = buyerTaxFromHistory(input.customerName, input.cin7Vat, input.history);
  return {
    vat: input.saved?.vat?.trim() || prior.vat,
    eori: input.saved?.eori?.trim() || prior.eori,
  };
}

function blank(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 80) : null;
}

/** Null when the entered VAT and EORI match what is already saved, or both are blank and nothing is saved. */
export function tradeDetailsToWrite(saved: SavedTrade | null, entered: { vat: string; eori: string }): TradeWrite | null {
  const next = { vat: blank(entered.vat), eori: blank(entered.eori) };
  if (!saved && !next.vat && !next.eori) return null;
  const prevVat = saved?.vat?.trim() || null;
  const prevEori = saved?.eori?.trim() || null;
  if (prevVat === next.vat && prevEori === next.eori) return null;
  return next;
}

function table(supabase: TradeDb) {
  return supabase.schema("logistics").from("customer_trade_details");
}

/** Writes VAT and EORI when they are new or changed. A database error does not throw. */
export async function rememberCustomerTrade(supabase: unknown, input: {
  customerId: string;
  customerName: string;
  vat: string;
  eori: string;
}) {
  const id = input.customerId.trim().toLowerCase();
  if (!CIN7_CUSTOMER_ID.test(id)) return;
  const db = supabase as TradeDb;
  try {
    const existing = await table(db).select("vat_number, eori_number").eq("cin7_customer_id", id).maybeSingle();
    if (existing.error) return;
    const saved = existing.data
      ? { vat: existing.data.vat_number, eori: existing.data.eori_number }
      : null;
    const next = tradeDetailsToWrite(saved, { vat: input.vat, eori: input.eori });
    if (!next) return;
    const row = {
      cin7_customer_id: id,
      customer_name: input.customerName.trim().slice(0, 200) || "Customer",
      vat_number: next.vat,
      eori_number: next.eori,
    };
    const savedRow = existing.data
      ? await table(db).update(row).eq("cin7_customer_id", id)
      : await table(db).insert(row);
    if (savedRow.error) return;
  } catch {
    return;
  }
}

export async function saveBuyerTrade(
  supabase: unknown,
  quotes: { customerId?: string | null; customerName?: string | null }[],
  entered: { vat: string; eori: string },
) {
  const customer = soleCustomer(quotes);
  if (!customer) return;
  await rememberCustomerTrade(supabase, {
    customerId: customer.id,
    customerName: customer.name,
    vat: entered.vat,
    eori: entered.eori,
  });
}
