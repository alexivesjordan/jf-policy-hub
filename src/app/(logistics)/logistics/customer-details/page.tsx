import { CustomerTradeDetails, type CustomerTradeRow } from "@/components/logistics/customer-trade-details";
import { moduleAllows } from "@/lib/access";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Customer details" };

export default async function CustomerDetailsPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const result = await supabase.schema("logistics").from("customer_trade_details")
    .select("cin7_customer_id, customer_name, vat_number, eori_number")
    .order("customer_name");
  const rows: CustomerTradeRow[] = (result.data ?? []).flatMap((row) => {
    const item = row as { cin7_customer_id?: string; customer_name?: string; vat_number?: string | null; eori_number?: string | null };
    if (!item.cin7_customer_id || !item.customer_name) return [];
    return [{
      cin7CustomerId: item.cin7_customer_id,
      customerName: item.customer_name,
      vatNumber: item.vat_number ?? "",
      eoriNumber: item.eori_number ?? "",
    }];
  });
  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Customer details</h1>
      {result.error
        ? <p role="alert" className="font-semibold">Customer details could not be read.</p>
        : <CustomerTradeDetails initial={rows} canEdit={profile ? moduleAllows(profile, "logistics", "edit") : false} />}
    </div>
  );
}
