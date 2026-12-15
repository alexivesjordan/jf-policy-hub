import { CategoryDefaultEditor } from "@/components/effort-table";
import { PricingForm } from "@/components/operations-forms";
import { PriceQuoteForm } from "@/components/price-quote-form";
import { RecentQuotes } from "@/components/recent-quotes";
import { loadRecentQuotes } from "@/features/sales/recent-quotes";
import { QuoteSettingsButton } from "@/components/quote-settings-button";
import { PageHeader } from "@/components/pulse/page-header";
import { listCin7CategoryDefaults, readOwnerSettings } from "@/features/operations/queries";
import type { PricingSettings } from "@/features/operations/types";
import { loadSavedAccess } from "@/features/operations/price-actions";
import { readLongCarryThresholdM } from "@/features/sales/quote-access";
import { ACCESS_PRICE_PLACEHOLDERS } from "@/lib/installs/access-price";
import { INSTALL_LENGTH_PLACEHOLDERS } from "@/lib/installs/install-length";
import { canEditQuoteSettings, requireSalesUser } from "@/lib/auth";
import { cin7IsConnected } from "@/lib/cin7/client";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageSkeleton } from "@/components/pulse/states";
import { oneParam } from "@/lib/utils";

export const metadata = { title: "Install quoting" };

const SEEDED_PRICING: PricingSettings = {
  version: 1,
  markup_independent: 0.4,
  markup_franchisee: 0.4,
  markup_trade: 0.5,
  markup_big_corporate: 0.8,
  min_job_charge: null,
  margin_floor_pct: null,
  custom_deposit_fraction: 1 / 3,
  large_order_threshold: 50000,
  variation_rounding_hours: 0.5,
  sled_track_width_m: null,
  sled_base_minutes: 180,
  sled_base_length_m: 10,
  sled_extra_minutes_per_m: 6,
  access_floor_uplift: ACCESS_PRICE_PLACEHOLDERS.floorUplift,
  access_step_uplift: ACCESS_PRICE_PLACEHOLDERS.stepUplift,
  access_long_carry_threshold_m: ACCESS_PRICE_PLACEHOLDERS.longCarryThresholdM,
  access_long_carry_uplift: ACCESS_PRICE_PLACEHOLDERS.longCarryUplift,
  install_hours_per_day: INSTALL_LENGTH_PLACEHOLDERS.hoursPerDay,
  install_floor_hours: INSTALL_LENGTH_PLACEHOLDERS.floorHours,
  install_step_hours: INSTALL_LENGTH_PLACEHOLDERS.stepHours,
  install_long_carry_hours: INSTALL_LENGTH_PLACEHOLDERS.longCarryHours,
  local_max_miles: 30,
  change_reason: null,
  created_at: "",
};

export default function SalesQuotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <QuoteBody searchParams={searchParams} />
    </Suspense>
  );
}

async function QuoteBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const profile = await requireSalesUser();
  const order = oneParam((await searchParams).order)?.trim() ?? "";
  const [canEdit, pricing, categories, recent, savedAccess, longCarryThresholdM] = await Promise.all([
    canEditQuoteSettings(),
    readOwnerSettings().catch(() => null),
    listCin7CategoryDefaults().catch(() => []),
    loadRecentQuotes(),
    order ? loadSavedAccess(order) : Promise.resolve(null),
    readLongCarryThresholdM(),
  ]);
  const rates = pricing ?? SEEDED_PRICING;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse Sales"
        title="Install quoting"
        actions={
          <QuoteSettingsButton title="Install quoting settings">
            <section className="space-y-3">
              <h2 className="font-display text-xl">Markups and floors</h2>
              <PricingForm
                locked={!canEdit}
                version={Number(rates.version)}
                markups={{
                  independent: Number(rates.markup_independent),
                  franchisee: Number(rates.markup_franchisee),
                  trade: Number(rates.markup_trade),
                  corporate: Number(rates.markup_big_corporate),
                }}
                minJobCharge={rates.min_job_charge == null ? null : Number(rates.min_job_charge)}
                marginFloor={rates.margin_floor_pct == null ? null : Number(rates.margin_floor_pct)}
                depositFraction={Number(rates.custom_deposit_fraction)}
                largeOrderThreshold={Number(rates.large_order_threshold)}
                roundingHours={Number(rates.variation_rounding_hours)}
                sledTrackWidthM={rates.sled_track_width_m == null ? null : Number(rates.sled_track_width_m)}
                sledBaseMinutes={rates.sled_base_minutes == null ? 180 : Number(rates.sled_base_minutes)}
                sledBaseLengthM={rates.sled_base_length_m == null ? 10 : Number(rates.sled_base_length_m)}
                sledExtraMinutesPerMetre={rates.sled_extra_minutes_per_m == null ? 6 : Number(rates.sled_extra_minutes_per_m)}
                accessFloorUplift={rates.access_floor_uplift == null ? ACCESS_PRICE_PLACEHOLDERS.floorUplift : Number(rates.access_floor_uplift)}
                accessStepUplift={rates.access_step_uplift == null ? ACCESS_PRICE_PLACEHOLDERS.stepUplift : Number(rates.access_step_uplift)}
                accessLongCarryThresholdM={rates.access_long_carry_threshold_m == null ? ACCESS_PRICE_PLACEHOLDERS.longCarryThresholdM : Number(rates.access_long_carry_threshold_m)}
                accessLongCarryUplift={rates.access_long_carry_uplift == null ? ACCESS_PRICE_PLACEHOLDERS.longCarryUplift : Number(rates.access_long_carry_uplift)}
                installHoursPerDay={rates.install_hours_per_day == null ? INSTALL_LENGTH_PLACEHOLDERS.hoursPerDay : Number(rates.install_hours_per_day)}
                installFloorHours={rates.install_floor_hours == null ? INSTALL_LENGTH_PLACEHOLDERS.floorHours : Number(rates.install_floor_hours)}
                installStepHours={rates.install_step_hours == null ? INSTALL_LENGTH_PLACEHOLDERS.stepHours : Number(rates.install_step_hours)}
                installLongCarryHours={rates.install_long_carry_hours == null ? INSTALL_LENGTH_PLACEHOLDERS.longCarryHours : Number(rates.install_long_carry_hours)}
                localMaxMiles={rates.local_max_miles == null ? 30 : Number(rates.local_max_miles)}
              />
            </section>
            <section className="space-y-3">
              <h2 className="font-display text-xl">Category effort</h2>
              <p className="text-sm text-grey">Used when a product has not had its own time confirmed.</p>
              {categories.length > 0 ? (
                <CategoryDefaultEditor rows={categories} locked={!canEdit} />
              ) : (
                <p className="text-sm text-grey">No category defaults are saved yet.</p>
              )}
            </section>
          </QuoteSettingsButton>
        }
      />
      <RecentQuotes rows={recent.rows} error={recent.error} />
      <PriceQuoteForm
        cin7Connected={cin7IsConnected()}
        initialOrder={order}
        initialAccess={savedAccess?.answers ?? null}
        initialCustomerName={savedAccess?.customerName ?? ""}
        initialInstallDate={savedAccess?.installDate ?? ""}
        repName={profile.full_name?.trim() || ""}
        longCarryThresholdM={longCarryThresholdM}
      />
    </div>
  );
}
