import { resolveCin7LineNets } from "@/lib/cin7/line-nets";
import { tilesPerPackFromProduct } from "@/lib/pricer/flooring";
import { normaliseHsCode } from "@/features/logistics/commercial-invoice/rules";
import { ISO3_TO_ISO2, iso2FromIso3 } from "@/lib/iso3166";
import { normaliseUkPostcode } from "@/lib/quotes/postcode";
import type { Cin7Quote, Cin7QuoteLine } from "@/lib/cin7/types";

export type Cin7Getter = (path: "sale" | "saleList" | "product" | "customer", query: Record<string, string>) => Promise<unknown>;

export type Cin7SaleReadOptions = {
  /** Customer reads already started for this request, keyed by CustomerID. */
  customers?: Map<string, Promise<Record<string, unknown> | null>>;
  /** Skip GET /product. Customs then come from the local cache, with one fallback read per missing SKU. */
  skipProducts?: boolean;
};

export type Cin7ProductCustoms = {
  sku: string | null;
  hsCode: string | null;
  originCountry: string | null;
  netWeightKg: number | null;
  length: number | null;
  width: number | null;
  height: number | null;
  dimensionUnit: string | null;
};

const ORDER_NUMBER = /^[A-Za-z0-9-]{1,40}$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function list(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.map(record).filter((item): item is Record<string, unknown> => item !== null);
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function amount(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function saleId(row: Record<string, unknown>) {
  return text(row.SaleID) ?? text(row.ID);
}

function boxOrder(left: string, right: string) {
  const leftNumber = /(\d+)\s*$/.exec(left);
  const rightNumber = /(\d+)\s*$/.exec(right);
  if (leftNumber && rightNumber && leftNumber[1] !== rightNumber[1]) return Number(leftNumber[1]) - Number(rightNumber[1]);
  return left.localeCompare(right);
}

/** Distinct Box values from Fulfilments[].Pack.Lines[]. Cin7 does not send parcel type or box size. */
export function packBoxes(sale: Record<string, unknown> | null | undefined) {
  const seen = new Set<string>();
  const boxes: string[] = [];
  for (const fulfilment of list(sale?.Fulfilments)) {
    const status = text(fulfilment.FulFilmentStatus) ?? text(fulfilment.Status) ?? "";
    if (/void/i.test(status)) continue;
    for (const line of list(record(fulfilment.Pack)?.Lines)) {
      const box = text(line.Box);
      if (!box || seen.has(box)) continue;
      seen.add(box);
      boxes.push(box);
    }
  }
  return boxes.sort(boxOrder);
}

function weightKg(product: Record<string, unknown>) {
  const units = text(product.WeightUnits)?.toLowerCase();
  if (units && units !== "kg" && units !== "kilogram" && units !== "kilograms") return null;
  const weight = amount(product.Weight);
  if (weight == null || weight <= 0) return null;
  return weight;
}

/**
 * Delivery address for this order.
 * Sale.ShippingAddress is the address on the sale (Ship to other or a chosen
 * ship-to), including a ship-to that only fills Company or the display lines.
 * The customer card is used only when that sale address is empty, and only
 * its DefaultForType shipping address. Billing, a non-default shipping
 * address, and sale notes are not the delivery address: on SO-00650 the first
 * customer shipping address was a historic site.
 */
export type DeliverySource = "sale" | "default-shipping" | "none";

function deliveryChoice(customer: Record<string, unknown> | null, sale: Record<string, unknown>): { address: Record<string, unknown> | null; source: DeliverySource } {
  const onSale = filledAddress(record(sale.ShippingAddress));
  if (onSale) return { address: onSale, source: "sale" };
  const addresses = list(customer?.Addresses);
  const fallback = addresses.find((address) => text(address.Type) === "Shipping" && address.DefaultForType === true) ?? null;
  if (fallback) return { address: fallback, source: "default-shipping" };
  return { address: null, source: "none" };
}

function deliveryAddress(customer: Record<string, unknown> | null, sale: Record<string, unknown>) {
  return deliveryChoice(customer, sale).address;
}

const UK_POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i;

/** A display line that is only a country is not a delivery address. */
function meaningfulAddressText(value: string | null) {
  if (!value) return false;
  const stripped = value.replace(/\b(united kingdom|great britain|england|uk)\b/gi, "").replace(/[^A-Za-z0-9]/g, "");
  return stripped.length > 0;
}

function filledAddress(address: Record<string, unknown> | null) {
  if (!address) return null;
  const structured = [text(address.Line1), text(address.Line2), text(address.City), text(address.State), text(address.Postcode)].some(Boolean);
  const displayed = [text(address.DisplayAddressLine1), text(address.DisplayAddressLine2), text(address.Company)].some(meaningfulAddressText);
  return structured || displayed ? address : null;
}

/** Postcode on this address. The Postcode field wins. Display lines are used only when that field is empty. Notes are not read. */
function postcodeOf(address: Record<string, unknown> | null) {
  if (!address) return null;
  const direct = text(address.Postcode);
  if (direct) return normaliseUkPostcode(direct);
  const blob = [address.DisplayAddressLine1, address.DisplayAddressLine2, address.Line1, address.Line2, address.City, address.Company]
    .map(text)
    .filter((part): part is string => Boolean(part))
    .join(" ");
  const match = blob.match(UK_POSTCODE);
  return match?.[1] ? normaliseUkPostcode(match[1]) : null;
}

function shippingPostcode(customer: Record<string, unknown> | null, sale: Record<string, unknown>) {
  return postcodeOf(deliveryAddress(customer, sale));
}

const COUNTRY_ISO: Record<string, string> = {
  "united kingdom": "GB",
  uk: "GB",
  "great britain": "GB",
  england: "GB",
  france: "FR",
  germany: "DE",
  netherlands: "NL",
  holland: "NL",
  ireland: "IE",
  spain: "ES",
  china: "CN",
  taiwan: "TW",
  italy: "IT",
  belgium: "BE",
  greece: "GR",
  poland: "PL",
  portugal: "PT",
  sweden: "SE",
  norway: "NO",
  switzerland: "CH",
  suisse: "CH",
  schweiz: "CH",
  svizzera: "CH",
  suiza: "CH",
  swiss: "CH",
  "united states": "US",
  usa: "US",
  "united states of america": "US",
  "czech republic": "CZ",
  turkey: "TR",
  uae: "AE",
  scotland: "GB",
  wales: "GB",
  "northern ireland": "GB",
};

function countryKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** English CLDR names for assigned ISO2 codes. A name shared by two codes is omitted. */
function englishRegionNames() {
  let display: Intl.DisplayNames;
  try {
    display = new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return new Map<string, string>();
  }
  const names = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const iso2 of new Set(Object.values(ISO3_TO_ISO2))) {
    let label: string | undefined;
    try {
      label = display.of(iso2);
    } catch {
      continue;
    }
    if (!label || label.toUpperCase() === iso2) continue;
    const key = countryKey(label);
    if (ambiguous.has(key)) continue;
    const prior = names.get(key);
    if (prior && prior !== iso2) {
      ambiguous.add(key);
      names.delete(key);
      continue;
    }
    names.set(key, iso2);
  }
  return names;
}

const ENGLISH_REGION_NAMES = englishRegionNames();

function isoCountry(value: string | null) {
  if (!value) return null;
  const trimmed = value.trim();
  const named = COUNTRY_ISO[countryKey(trimmed)];
  if (named) return named;
  if (/^[A-Za-z]{2}$/.test(trimmed)) {
    const code = trimmed.toUpperCase();
    return code === "EL" ? "GR" : code;
  }
  if (/^[A-Za-z]{3}$/.test(trimmed)) return iso2FromIso3(trimmed);
  return ENGLISH_REGION_NAMES.get(countryKey(trimmed)) ?? null;
}

/** ISO code when the text is a known country, otherwise the trimmed text. */
export function canonicalCountry(value: string | null | undefined) {
  const raw = value?.trim() ?? "";
  if (!raw) return "";
  return isoCountry(raw) ?? raw;
}

/** Sale shipping country, then sale billing, then the customer. A street is not required. */
export function destinationCountryOf(customer: Record<string, unknown> | null, sale: Record<string, unknown>) {
  const addresses = list(customer?.Addresses);
  const customerCountry = (type: string) => isoCountry(text(addresses.find((address) => text(address.Type) === type && address.DefaultForType === true)?.Country));
  return isoCountry(text(record(sale.ShippingAddress)?.Country))
    ?? isoCountry(text(record(sale.BillingAddress)?.Country))
    ?? customerCountry("Shipping")
    ?? customerCountry("Billing")
    ?? addresses.map((address) => isoCountry(text(address.Country))).find((code): code is string => Boolean(code))
    ?? null;
}

function productHsCode(product: Record<string, unknown>) {
  const raw = text(product.HSCode);
  return raw ? normaliseHsCode(raw) : null;
}

function productOrigin(product: Record<string, unknown>) {
  return isoCountry(text(product.CountryOfOriginCode)) ?? isoCountry(text(product.CountryOfOrigin));
}

function billingAddress(customer: Record<string, unknown> | null, sale: Record<string, unknown>) {
  const onSale = filledAddress(record(sale.BillingAddress));
  if (onSale) return onSale;
  return list(customer?.Addresses).find((address) => text(address.Type) === "Billing" && address.DefaultForType === true) ?? null;
}

function addressLines(address: Record<string, unknown> | null) {
  if (!address) return null;
  const postcode = postcodeOf(address);
  const structured = [text(address.Line1), text(address.Line2), text(address.City), text(address.State)].filter((part): part is string => Boolean(part));
  const displayed = [text(address.DisplayAddressLine1), text(address.DisplayAddressLine2)].filter((part): part is string => meaningfulAddressText(part));
  const parts = [text(address.Company), ...(structured.length ? structured : displayed)].filter((part): part is string => Boolean(part));
  const compact = postcode?.replace(/\s+/g, "").toUpperCase();
  if (postcode && compact && !parts.some((part) => part.replace(/\s+/g, "").toUpperCase().includes(compact))) parts.push(postcode);
  return parts.length ? parts.join(", ") : null;
}

/** Parts used to decide whether two deliveries are the same. Display lines stand in only when the street fields are empty. */
function shippingAddressParts(address: Record<string, unknown> | null) {
  if (!address) return null;
  const line1 = text(address.Line1) ?? "";
  const line2 = text(address.Line2) ?? "";
  const city = text(address.City) ?? "";
  const state = text(address.State) ?? "";
  const structured = Boolean(line1 || line2 || city || state);
  const display1 = text(address.DisplayAddressLine1);
  const display2 = text(address.DisplayAddressLine2);
  return {
    company: text(address.Company) ?? "",
    line1: structured ? line1 : meaningfulAddressText(display1) ? display1 ?? "" : "",
    line2: structured ? line2 : meaningfulAddressText(display2) ? display2 ?? "" : "",
    city,
    state,
    postcode: postcodeOf(address) ?? "",
    country: text(address.Country) ?? "",
  };
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/**
 * Customer email for the access form, first match wins:
 * 1. Sale.Email — the customer contact email stored on this order.
 * 2. Customer.Email — only when a payload has a top-level customer email.
 * 3. The customer Contacts row whose Name matches sale.Contact, when that row has an email.
 * 4. The customer's default contact email (Contacts.Default).
 * On SO-00650, Sale.Email was blank and the contact named on the sale had no email,
 * so none of these fields held the address. The rep enters it before booking.
 */
export type EmailSource = "sale" | "customer" | "named-contact" | "default-contact";

export function orderContactEmailChoice(sale: Record<string, unknown>, customer: Record<string, unknown> | null): { email: string; source: EmailSource } | null {
  const saleEmail = emailValue(sale.Email);
  if (saleEmail) return { email: saleEmail, source: "sale" };
  const customerEmail = emailValue(customer?.Email);
  if (customerEmail) return { email: customerEmail, source: "customer" };
  const named = namedContactEmail(customer, text(sale.Contact));
  if (named) return { email: named, source: "named-contact" };
  const fallback = defaultContactEmail(customer);
  if (fallback) return { email: fallback, source: "default-contact" };
  return null;
}

export function orderContactEmail(sale: Record<string, unknown>, customer: Record<string, unknown> | null) {
  return orderContactEmailChoice(sale, customer)?.email ?? null;
}

function emailValue(value: unknown) {
  const raw = text(value);
  if (!raw) return null;
  const match = raw.match(EMAIL);
  return match ? match[0] : null;
}

function namedContactEmail(customer: Record<string, unknown> | null, name: string | null) {
  if (!name) return null;
  const wanted = name.toLowerCase();
  const match = list(customer?.Contacts).find((contact) => text(contact.Name)?.toLowerCase() === wanted);
  return emailValue(match?.Email);
}

function defaultContact(customer: Record<string, unknown> | null) {
  return list(customer?.Contacts).find((contact) => contact.Default === true) ?? null;
}

function defaultContactEmail(customer: Record<string, unknown> | null) {
  return emailValue(defaultContact(customer)?.Email);
}

const CARRIER_NAMES: Record<string, string> = {
  FEDI: "FedEx",
  FEDEX: "FedEx",
  DHL: "DHL",
  UPS: "UPS",
  TNT: "TNT",
  DPD: "DPD",
  EUROPA: "Europa",
};

function carrierLabel(value: string | null) {
  if (!value) return null;
  const trimmed = value.trim();
  const mapped = CARRIER_NAMES[trimmed.toUpperCase()];
  if (mapped) return mapped;
  if (/^[A-Z0-9]{2,6}$/.test(trimmed)) return null;
  return trimmed;
}

export function saleCourier(saleCarrier: string | null, customerCarrier: string | null) {
  return carrierLabel(saleCarrier) ?? carrierLabel(customerCarrier) ?? customerCarrier?.trim() ?? "";
}

function orderDocument(sale: Record<string, unknown>) {
  const order = record(sale.Order);
  const orderLines = list(order?.Lines);
  const source = orderLines.length > 0 ? order : record(sale.Quote);
  return {
    document: source,
    lines: list(source?.Lines),
    charges: list(source?.AdditionalCharges),
    fromQuote: orderLines.length === 0,
  };
}

function productsOf(body: unknown) {
  const root = record(body);
  if (!root) return [];
  const products = list(root.Products);
  if (products.length > 0) return products;
  return text(root.SKU) || text(root.ID) ? [root] : [];
}

function customerOf(body: unknown) {
  const root = record(body);
  if (!root) return null;
  const listed = list(root.CustomerList);
  if (listed.length > 0) return listed[0];
  return list(root.Addresses).length > 0 || text(root.ID) ? root : null;
}

function positiveAmount(value: unknown) {
  const parsed = amount(value);
  if (parsed == null || parsed <= 0) return null;
  return parsed;
}

/** HS code, origin, kilogram weight, and product dimensions from one Cin7 product. */
export function customsFromProduct(product: Record<string, unknown>): Cin7ProductCustoms {
  const unit = text(product.DimensionsUnits);
  return {
    sku: text(product.SKU),
    hsCode: productHsCode(product),
    originCountry: productOrigin(product),
    netWeightKg: weightKg(product),
    length: positiveAmount(product.Length),
    width: positiveAmount(product.Width),
    height: positiveAmount(product.Height),
    dimensionUnit: unit ? unit.slice(0, 16) : null,
  };
}

/** Catalogue fields the daily product sync stores for install and service quotes. */
export function catalogueFromProduct(product: Record<string, unknown>) {
  const rawWeight = amount(product.Weight);
  return {
    ...customsFromProduct(product),
    category: text(product.Category),
    uom: text(product.UOM),
    tilesPerPack: tilesPerPackFromProduct(product),
    weightIgnored: weightKg(product) == null && rawWeight != null && rawWeight > 0,
  };
}

function lineWithProduct(line: Cin7QuoteLine, product: Record<string, unknown>): Cin7QuoteLine {
  return {
    ...line,
    sku: text(product.SKU) ?? line.sku,
    cin7Category: text(product.Category),
    unitWeightKg: weightKg(product),
    hsCode: productHsCode(product),
    originCountry: productOrigin(product),
    length: amount(product.Length),
    width: amount(product.Width),
    height: amount(product.Height),
    dimensionUnit: text(product.DimensionsUnits),
    uom: text(product.UOM),
    tilesPerPack: tilesPerPackFromProduct(product),
  };
}

function isOpenQuote(sale: Record<string, unknown>, fromQuote: boolean, pricedQuoteLines: number) {
  if (!fromQuote) return false;
  if (pricedQuoteLines > 0) return true;
  const status = (text(sale.Status) ?? "").toUpperCase();
  const quoteStatus = (text(record(sale.Quote)?.Status) ?? "").toUpperCase();
  return status === "ESTIMATING" || status === "ESTIMATED" || quoteStatus === "DRAFT";
}

async function loadCustomer(
  customerId: string | null,
  get: Cin7Getter,
  cache?: Map<string, Promise<Record<string, unknown> | null>>,
) {
  if (!customerId) return null;
  const read = () => Promise.resolve(get("customer", { ID: customerId, Limit: "1" })).then(customerOf);
  if (!cache) return read();
  const existing = cache.get(customerId);
  if (existing) return existing;
  const pending = read();
  cache.set(customerId, pending);
  return pending;
}

/**
 * Sale list, one sale, its products, and the delivery postcode.
 * The postcode is sale.ShippingAddress.Postcode. Phone, email, and street
 * lines are not copied onto the quote.
 */
export async function readCin7Sale(orderNumberOrId: string, get: Cin7Getter, options?: Cin7SaleReadOptions): Promise<Cin7Quote | null> {
  const lookup = orderNumberOrId.trim();
  if (!lookup) return null;

  let sale: Record<string, unknown> | null = null;
  let listed: Record<string, unknown> | null = null;
  if (GUID.test(lookup)) {
    sale = record(await get("sale", { ID: lookup }));
  } else {
    if (!ORDER_NUMBER.test(lookup)) throw new Error("Enter an order number such as SO-00490.");
    listed = await findSale(lookup, get);
    if (!listed) return null;
    const id = saleId(listed);
    if (!id) return null;
    sale = record(await get("sale", { ID: id }));
  }
  if (!sale || !saleId(sale)) return null;

  const { document, lines, charges, fromQuote } = orderDocument(sale);
  const priced = lines.filter((line) => (amount(line.Quantity) ?? 0) > 0);
  const pricedCharges = charges.filter((charge) => (amount(charge.Quantity) ?? 1) > 0);
  const money = resolveCin7LineNets(
    priced.map((line) => ({ total: amount(line.Total), tax: amount(line.Tax) })),
    pricedCharges.map((charge) => ({
      description: text(charge.Description) ?? "Additional charge",
      total: amount(charge.Total),
      tax: amount(charge.Tax),
    })),
    { beforeTax: amount(document?.TotalBeforeTax), includingTax: amount(document?.Total) },
  );
  const products = new Map<string, Record<string, unknown>>();
  if (!options?.skipProducts) {
    const productJobs = priced.flatMap((line) => {
      const productId = text(line.ProductID);
      const sku = text(line.SKU);
      const key = productId ?? sku;
      if (!key || products.has(key)) return [];
      products.set(key, {});
      const query: Record<string, string> = { Limit: "1", IncludeDeprecated: "true" };
      if (productId) query.ID = productId;
      else if (sku) query.Sku = sku;
      return [{ key, query }];
    });
    let productCursor = 0;
    async function loadProduct() {
      for (;;) {
        const index = productCursor;
        productCursor += 1;
        const job = productJobs[index];
        if (!job) return;
        products.set(job.key, productsOf(await get("product", job.query))[0] ?? {});
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, productJobs.length) }, () => loadProduct()));
  }

  const customerId = text(sale.CustomerID) ?? text(listed?.CustomerID);
  const customer = await loadCustomer(customerId, get, options?.customers);
  const delivered = deliveryChoice(customer, sale);
  const quoteLines: Cin7QuoteLine[] = priced.map((line, index) => {
    const productId = text(line.ProductID);
    const sku = text(line.SKU);
    const product = products.get(productId ?? sku ?? "") ?? {};
    return lineWithProduct({
      sku,
      lineId: text(line.ID),
      productName: text(line.Name) ?? text(product.Name) ?? sku ?? "Item",
      category: null,
      productId,
      qty: amount(line.Quantity) ?? 0,
      lineNet: money.lineNets[index] ?? null,
    }, product);
  });

  const number = text(record(sale.Order)?.SaleOrderNumber) ?? text(listed?.OrderNumber) ?? lookup;
  return {
    id: saleId(sale) as string,
    number,
    customerName: text(sale.Customer) ?? text(customer?.Name) ?? "",
    customerRef: text(sale.CustomerReference) ?? text(listed?.CustomerReference) ?? "",
    segment: null,
    customerType: null,
    postcode: delivered.address ? postcodeOf(delivered.address) : null,
    postcodeSource: delivered.source === "sale" ? "delivery" : delivered.source === "default-shipping" ? "customer" : null,
    currency: text(sale.Currency) ?? text(customer?.Currency) ?? text(record(sale.Order)?.Currency),
    buyerAddress: addressLines(billingAddress(customer, sale)),
    consigneeAddress: addressLines(delivered.address),
    shippingAddress: shippingAddressParts(delivered.address),
    destinationCountry: destinationCountryOf(customer, sale),
    deliveryCity: text(delivered.address?.City),
    customerId,
    contactName: text(sale.Contact) ?? text(defaultContact(customer)?.Name) ?? "",
    contactEmail: emailValue(sale.Email) ?? defaultContactEmail(customer) ?? "",
    courier: saleCourier(text(sale.Carrier), text(customer?.Carrier)),
    buyerVat: text(customer?.TaxNumber) ?? "",
    boxes: packBoxes(sale),
    lines: quoteLines,
    additionalCharges: money.charges,
    specialInstructions: text(sale.ShippingNotes) ?? "",
    usedQuoteLines: fromQuote && quoteLines.length > 0,
    quoteOnly: isOpenQuote(sale, fromQuote, quoteLines.length),
    taxStripped: money.taxStripped,
    moneyFlags: money.flags,
    weightIgnored: priced.some((line) => {
      const product = products.get(text(line.ProductID) ?? text(line.SKU) ?? "");
      const raw = product ? amount(product.Weight) : null;
      return product != null && weightKg(product) == null && raw != null && raw > 0;
    }),
  };
}

export type CachedProductCustoms = {
  sku: string;
  hsCode: string | null;
  origin: string | null;
  netWeightKg: number | null;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  dimensionUnit?: string | null;
  /** Cin7 Category. Present only when the daily sync stored install attributes. */
  category?: string | null;
  /** Cin7 UOM. Present only when the daily sync stored install attributes. */
  uom?: string | null;
  /** Tiles in a pack. Present only when the daily sync stored install attributes. */
  tilesPerPack?: number | null;
  /** A positive weight was not in kilograms. */
  weightIgnored?: boolean;
  /**
   * True when this row was written by the product sync after install attributes existed.
   * An older customs row is not a cache hit: category, UOM, and tiles-per-pack are still missing.
   */
  attributesSynced?: boolean;
};

/** Copy a local customs row onto each matching line. A missing SKU is left for Cin7. */
export function applyCachedCustoms(quote: Cin7Quote, rows: CachedProductCustoms[]): Cin7Quote {
  if (!rows.length) return quote;
  const bySku = new Map(rows.map((row) => [row.sku, row]));
  let weightIgnored = quote.weightIgnored === true;
  const lines = quote.lines.map((line) => {
    const row = line.sku ? bySku.get(line.sku) : undefined;
    if (!row) return line;
    if (row.weightIgnored) weightIgnored = true;
    return {
      ...line,
      hsCode: row.hsCode,
      originCountry: row.origin,
      unitWeightKg: row.netWeightKg,
      length: row.length ?? null,
      width: row.width ?? null,
      height: row.height ?? null,
      dimensionUnit: row.dimensionUnit ?? null,
      ...(row.category !== undefined ? { cin7Category: row.category } : {}),
      ...(row.uom !== undefined ? { uom: row.uom } : {}),
      ...(row.tilesPerPack !== undefined ? { tilesPerPack: row.tilesPerPack } : {}),
    };
  });
  return weightIgnored ? { ...quote, lines, weightIgnored: true } : { ...quote, lines };
}

/**
 * One GET /product per product that has no local customs row.
 * The same product on several orders is read once.
 */
export async function attachUncachedProducts(quotes: Cin7Quote[], cachedSkus: ReadonlySet<string>, get: Cin7Getter) {
  const jobs: { key: string; query: Record<string, string> }[] = [];
  const seen = new Set<string>();
  for (const quote of quotes) {
    for (const line of quote.lines) {
      const sku = line.sku?.trim() || null;
      if (sku && cachedSkus.has(sku)) continue;
      const key = line.productId ?? sku;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const query: Record<string, string> = { Limit: "1", IncludeDeprecated: "true" };
      if (line.productId) query.ID = line.productId;
      else query.Sku = sku as string;
      jobs.push({ key, query });
    }
  }
  const products = new Map<string, Record<string, unknown>>();
  let cursor = 0;
  async function worker() {
    for (;;) {
      const index = cursor;
      cursor += 1;
      const job = jobs[index];
      if (!job) return;
      products.set(job.key, productsOf(await get("product", job.query))[0] ?? {});
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, () => worker()));
  if (products.size === 0) return quotes;
  return quotes.map((quote) => {
    let weightIgnored = quote.weightIgnored === true;
    const lines = quote.lines.map((line) => {
      const sku = line.sku?.trim() || null;
      if (sku && cachedSkus.has(sku)) return line;
      const product = products.get(line.productId ?? sku ?? "");
      if (!product) return line;
      const raw = amount(product.Weight);
      if (weightKg(product) == null && raw != null && raw > 0) weightIgnored = true;
      return lineWithProduct(line, product);
    });
    return { ...quote, lines, weightIgnored };
  });
}

/** Site address and contact for the install record. Not copied onto the priced quote. */
export async function readCin7BookingDetails(orderNumberOrId: string, get: Cin7Getter) {
  const lookup = orderNumberOrId.trim();
  if (!lookup) return null;
  let sale: Record<string, unknown> | null = null;
  if (GUID.test(lookup)) {
    sale = record(await get("sale", { ID: lookup }));
  } else {
    if (!ORDER_NUMBER.test(lookup)) return null;
    const listed = await findSale(lookup, get);
    const id = listed ? saleId(listed) : null;
    if (!id) return null;
    sale = record(await get("sale", { ID: id }));
  }
  if (!sale) return null;
  const customerId = text(sale.CustomerID);
  const customer = customerId ? customerOf(await get("customer", { ID: customerId, Limit: "1" })) : null;
  return {
    siteAddress: addressLines(deliveryAddress(customer, sale)),
    contactName: text(sale.Contact) ?? text(customer?.Name),
    contactEmail: orderContactEmail(sale, customer),
    contactPhone: text(sale.Phone) ?? text(customer?.Phone),
  };
}

/** Address and contact for a service visit. Read only. No quote fields. */
export async function readCin7ServicePrefill(orderNumberOrId: string, get: Cin7Getter) {
  const lookup = orderNumberOrId.trim();
  if (!lookup) return null;
  let sale: Record<string, unknown> | null = null;
  if (GUID.test(lookup)) {
    sale = record(await get("sale", { ID: lookup }));
  } else {
    if (!ORDER_NUMBER.test(lookup)) return null;
    const listed = await findSale(lookup, get);
    const id = listed ? saleId(listed) : null;
    if (!id) return null;
    sale = record(await get("sale", { ID: id }));
  }
  if (!sale) return null;
  const customerId = text(sale.CustomerID);
  const customer = customerId ? customerOf(await get("customer", { ID: customerId, Limit: "1" })) : null;
  const address = deliveryAddress(customer, sale);
  const postcode = postcodeOf(address);
  const contact = defaultContact(customer);
  return {
    customerName: text(sale.Customer) ?? text(customer?.Name) ?? "",
    addressLine1: text(address?.Line1) ?? text(address?.DisplayAddressLine1) ?? text(address?.Company) ?? "",
    addressLine2: text(address?.Line2) ?? "",
    city: text(address?.City) ?? "",
    postcode: postcode ? normaliseUkPostcode(postcode) : "",
    contactName: text(sale.Contact) ?? text(contact?.Name) ?? text(customer?.Name) ?? "",
    contactEmail: orderContactEmail(sale, customer) ?? "",
    contactPhone: text(sale.Phone) ?? text(customer?.Phone) ?? text(contact?.Phone) ?? "",
  };
}

/** Chosen delivery address, postcode, and email, with the rung each one came from. */
export async function readCin7AddressReport(orderNumberOrId: string, get: Cin7Getter) {
  const lookup = orderNumberOrId.trim();
  if (!lookup) return null;
  let sale: Record<string, unknown> | null = null;
  if (GUID.test(lookup)) {
    sale = record(await get("sale", { ID: lookup }));
  } else {
    if (!ORDER_NUMBER.test(lookup)) return null;
    const listed = await findSale(lookup, get);
    const id = listed ? saleId(listed) : null;
    if (!id) return null;
    sale = record(await get("sale", { ID: id }));
  }
  if (!sale) return null;
  const customerId = text(sale.CustomerID);
  const customer = customerId ? customerOf(await get("customer", { ID: customerId, Limit: "1" })) : null;
  const chosen = deliveryChoice(customer, sale);
  const email = orderContactEmailChoice(sale, customer);
  return {
    address: addressLines(chosen.address),
    postcode: chosen.address ? shippingPostcode(customer, sale) : null,
    addressSource: chosen.source,
    email: email?.email ?? null,
    emailSource: email?.source ?? "none",
  };
}

/** Sale list Search can return other sales. Only an exact order number is accepted. */
async function findSale(orderNumber: string, get: Cin7Getter) {
  for (let page = 1; page <= 3; page += 1) {
    const body = record(await get("saleList", { Search: orderNumber, Page: String(page), Limit: "100" }));
    const rows = list(body?.SaleList);
    const exact = rows.filter((row) => text(row.OrderNumber)?.toLowerCase() === orderNumber.toLowerCase());
    if (exact.length > 1) throw new Error("More than one Cin7 sale has that order number.");
    if (exact.length === 1) return exact[0];
    const total = amount(body?.Total) ?? rows.length;
    if (rows.length === 0 || page * 100 >= total) return null;
  }
  return null;
}
