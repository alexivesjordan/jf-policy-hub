import { Suspense } from "react";
import { CategoryDefaultEditor, CategoryGapEditor, SkuEffortEditor, SyncProductsButton } from "@/components/effort-table";
import { NotifyRecipientsForm, PricingForm, TermsForm } from "@/components/operations-forms";
import { RateCardSettings } from "@/components/rate-card-settings";
import { Card } from "@/components/pulse/ui";
import { PageHeader } from "@/components/pulse/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/pulse/states";
import { getOfficeContext, listCategoriesWithoutDefault, listCin7CategoryDefaults, listInstallNotifyPeople, listSkuEffort, readOwnerSettings, readTerms } from "@/features/operations/queries";
import { canAdminOperations } from "@/lib/access";
import { requireOperationsUser } from "@/lib/auth";

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export const metadata = { title: "Effort table" };

export default function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsBody searchParams={searchParams} />
    </Suspense>
  );
}

async function SettingsBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireOperationsUser();
  const context = await getOfficeContext();
  const canEditEffort = canAdminOperations(profile) || profile.levels?.operations === "edit";
  const params = await searchParams;
  const search = one(params.search);
  const category = one(params.category);
  const status = one(params.status);
  const needs = one(params.needs);
  const page = Math.max(0, Number(one(params.page)) || 0);
  if (!context.is_owner && !canEditEffort) {
    return (
      <PageHeader
        eyebrow="Pulse Operations"
        title="Effort table"
      />
    );
  }

  if (!context.is_owner && !canAdminOperations(profile)) {
    const effort = await listSkuEffort({ search, category, status, needsAssembly: needs, offset: page * 50 }).catch(() => null);
    return (
      <div className="space-y-8">
        <PageHeader eyebrow="Pulse Operations" title="Effort table" />
        <Card>
          <h2 className="font-display text-2xl">Effort table</h2>
          <div className="mt-4">
            {effort ? (
              <SkuEffortEditor
                rows={effort.rows ?? []}
                page={page}
                total={effort.total ?? 0}
                filters={{ search, category, status, needsAssembly: needs }}
                categories={effort.categories ?? []}
              />
            ) : (
              <ErrorState title="The effort table is not available" />
            )}
          </div>
        </Card>
      </div>
    );
  }

  const [pricing, terms, categories, gaps, effort, notifyPeople] = await Promise.all([
    readOwnerSettings(),
    readTerms(),
    listCin7CategoryDefaults().catch(() => []),
    listCategoriesWithoutDefault().catch(() => []),
    listSkuEffort({ search, category, status, needsAssembly: needs, offset: page * 50 }).catch(() => null),
    listInstallNotifyPeople(),
  ]);
  const lines = terms?.charges_grid.lines ?? [];
  const schedule = terms?.cancellation_schedule.rows ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Pulse Operations"
        title="Effort table"
        actions={<SyncProductsButton />}
      />

      <Card>
        <h2 className="font-display text-2xl">Markups and floors</h2>
        <div className="mt-4">
          {pricing ? (
            <PricingForm
              version={Number(pricing.version)}
              markups={{
                independent: Number(pricing.markup_independent),
                franchisee: Number(pricing.markup_franchisee),
                trade: Number(pricing.markup_trade),
                corporate: Number(pricing.markup_big_corporate),
              }}
              minJobCharge={pricing.min_job_charge == null ? null : Number(pricing.min_job_charge)}
              marginFloor={pricing.margin_floor_pct == null ? null : Number(pricing.margin_floor_pct)}
              depositFraction={Number(pricing.custom_deposit_fraction)}
              largeOrderThreshold={Number(pricing.large_order_threshold)}
              roundingHours={Number(pricing.variation_rounding_hours)}
              sledTrackWidthM={pricing.sled_track_width_m == null ? null : Number(pricing.sled_track_width_m)}
              sledBaseMinutes={pricing.sled_base_minutes == null ? 180 : Number(pricing.sled_base_minutes)}
              sledBaseLengthM={pricing.sled_base_length_m == null ? 10 : Number(pricing.sled_base_length_m)}
              sledExtraMinutesPerMetre={pricing.sled_extra_minutes_per_m == null ? 6 : Number(pricing.sled_extra_minutes_per_m)}
              accessFloorUplift={pricing.access_floor_uplift == null ? 40 : Number(pricing.access_floor_uplift)}
              accessStepUplift={pricing.access_step_uplift == null ? 8 : Number(pricing.access_step_uplift)}
              accessLongCarryThresholdM={pricing.access_long_carry_threshold_m == null ? 25 : Number(pricing.access_long_carry_threshold_m)}
              accessLongCarryUplift={pricing.access_long_carry_uplift == null ? 75 : Number(pricing.access_long_carry_uplift)}
              installHoursPerDay={pricing.install_hours_per_day == null ? 9 : Number(pricing.install_hours_per_day)}
              installFloorHours={pricing.install_floor_hours == null ? 0.5 : Number(pricing.install_floor_hours)}
              installStepHours={pricing.install_step_hours == null ? 0.05 : Number(pricing.install_step_hours)}
              installLongCarryHours={pricing.install_long_carry_hours == null ? 1 : Number(pricing.install_long_carry_hours)}
              localMaxMiles={pricing.local_max_miles == null ? 30 : Number(pricing.local_max_miles)}
            />
          ) : (
            <EmptyState title="Pricing settings are not configured" description="Ask the owner to apply the pricing migration, then reload this page." />
          )}
          <h2 className="mt-8 font-sans text-2xl font-semibold">Rate card</h2>
          <div className="mt-4">
            <RateCardSettings stored={pricing?.rate_card} locked={!pricing} />
          </div>
        </div>
        {pricing ? (
          <p className="mt-4 text-sm text-grey">
            Minimum job charge: {pricing.min_job_charge == null ? "Not configured" : `£${pricing.min_job_charge}`}
            . Margin floor: {pricing.margin_floor_pct == null ? "Not configured" : `${Math.round(Number(pricing.margin_floor_pct) * 1000) / 10}%`}.
          </p>
        ) : null}
      </Card>

      {notifyPeople ? (
        <Card>
          <h2 className="font-display text-2xl">Install notifications</h2>
          <div className="mt-4">
            <NotifyRecipientsForm people={notifyPeople} />
          </div>
        </Card>
      ) : null}

      <Card>
        <h2 className="font-display text-2xl">Cin7 category defaults</h2>
        <div className="mt-4">
          {categories.length > 0 ? <CategoryDefaultEditor rows={categories} /> : <p className="text-sm text-ink">Apply the effort migration to seed category defaults.</p>}
        </div>
        <h3 className="font-display mt-8 text-xl">Categories with no default</h3>
        <div className="mt-4">
          <CategoryGapEditor rows={gaps} />
        </div>
      </Card>

      <Card>
        <div>
          <h2 className="font-display text-2xl">Effort table</h2>
        </div>
        <div className="mt-4">
          {effort ? (
            <SkuEffortEditor
              rows={effort.rows ?? []}
              page={page}
              total={effort.total ?? 0}
              filters={{ search, category, status, needsAssembly: needs }}
              categories={effort.categories ?? categories.map((row) => row.category)}
            />
          ) : (
            <ErrorState title="The effort table is not available" description="Apply the effort migration, then reload this page." />
          )}
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-2xl">Charges grid</h2>
        <p className="mt-2 text-sm text-grey">
          {terms ? `Version ${terms.version_label}. ${terms.is_live ? "Marked live." : "Not marked live."}` : "No terms version yet."}
        </p>
        <div className="mt-4">{lines.length > 0 ? <TermsForm lines={lines} /> : null}</div>
      </Card>

      <Card>
        <h2 className="font-display text-2xl">Cancellation schedule</h2>
        <p className="mt-2 text-sm text-grey">Shown from the current terms version. Editing it is not part of this screen.</p>
        <ul className="mt-4 space-y-2 text-sm">
          {schedule.map((row) => (
            <li key={row.notice} className="flex justify-between gap-4 border-b border-line py-2">
              <span>{row.notice}</span>
              <span className="text-grey">
                {row.charge_pct}%{row.plus_third_party_costs ? " plus third-party costs" : ""}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
