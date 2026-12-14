"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { enGB } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Button, Field, Input } from "@/components/pulse/ui";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { bookInstall, listInstallStartDates } from "@/features/sales/install-actions";
import { bookingEmailReady } from "@/lib/installs/booking-email";
import { isLongInstall, REQUESTED_NOTICE } from "@/lib/installs/status";
import { isWeekend } from "@/lib/pulse/booking-range";
import { installStartBlock } from "@/lib/pulse/install-dates";
import type { WarrantyChoice } from "@/lib/pulse/install-booking";
import { ukDate } from "@/components/install-sales-view";

type WarrantyPrices = {
  annualPm: number;
  twiceYearlyPm: number;
  extendedWarrantyOneOff: number;
  annualBundleYear1: number | null;
  twiceBundleYear1: number | null;
};

function iso(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function pounds(value: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value);
}

function useWideScreen() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(min-width: 768px)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(min-width: 768px)").matches,
    () => false,
  );
}

export function BookInstallDialog({
  quoteId,
  warranty,
  contactEmail,
  missingCin7Email = false,
  installDays = 1,
  localSite = false,
}: {
  quoteId: string;
  warranty: WarrantyPrices | null;
  contactEmail: string | null;
  missingCin7Email?: boolean;
  installDays?: number;
  localSite?: boolean;
}) {
  const wide = useWideScreen();
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [start, setStart] = useState<Date | undefined>();
  const [option, setOption] = useState<WarrantyChoice>("none");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [booked, setBooked] = useState<{ id: string; startOn: string; endOn: string; note: string; requested: boolean } | null>(null);
  const days = Math.max(1, installDays);
  const longInstall = isLongInstall(days);

  useEffect(() => {
    let cancelled = false;
    const from = new Date().toISOString().slice(0, 10);
    const to = addDays(from, 42);
    void listInstallStartDates(quoteId, from, to).then((result) => {
      if (cancelled) return;
      setDates(result.dates ?? []);
      setMessage(result.ok ? "" : result.message);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [quoteId]);

  const choices = warrantyChoices(warranty);

  async function confirm() {
    if (!start || installStartBlock(iso(start), days, localSite)) return;
    setSaving(true);
    const result = await bookInstall(quoteId, iso(start), option, contactEmail ?? email);
    setSaving(false);
    if (!result.ok) {
      setMessage(result.message);
      if (result.dates && result.dates.length > 0) setDates(result.dates);
      setStart(undefined);
      return;
    }
    const row = result.install ?? {};
    setBooked({
      id: String(row.id ?? ""),
      startOn: String(row.startOn ?? iso(start)),
      endOn: String(row.endOn ?? iso(start)),
      note: result.message,
      requested: String(row.status ?? "") === "requested" || longInstall,
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" />}>Book install</DialogTrigger>
      <DialogContent className="max-h-[min(92vh,52rem)] overflow-y-auto sm:max-w-md md:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{longInstall ? "Request install" : "Book install"}</DialogTitle>
        </DialogHeader>
        {booked ? (
          <div className="space-y-3 text-center">
            <p className="font-sans font-semibold">{booked.requested ? "Requested" : "Booked"} for {ukDate(booked.startOn)} – {ukDate(booked.endOn)}</p>
            {booked.requested ? <p className="font-sans text-sm font-semibold">{REQUESTED_NOTICE}</p> : null}
            {booked.note && booked.note !== "Install booked." && booked.note !== "Dates requested." ? <p className="text-sm">{booked.note}</p> : null}
            {booked.id ? <Link className="hover-link font-semibold underline decoration-primary" href={`/sales/installs/${booked.id}`}>Open the install</Link> : null}
          </div>
        ) : (
          <div className="space-y-6">
            <p className="text-center font-sans text-sm font-semibold">Install length: {days} {days === 1 ? "day" : "days"}</p>
            {longInstall ? <p className="text-center font-sans text-sm font-semibold">{REQUESTED_NOTICE}</p> : null}
            {message ? <p className="text-center text-sm">{message}</p> : null}
            {loaded && dates.length === 0 ? <p className="text-center text-sm text-grey">{longInstall ? "No weekdays in the next six weeks." : "No start dates are free in the next six weeks."}</p> : null}
            <div className="flex justify-center">
              <Calendar
                mode="single"
                locale={enGB}
                weekStartsOn={1}
                numberOfMonths={wide ? 2 : 1}
                selected={start}
                onSelect={(day) => {
                  if (!day || installStartBlock(iso(day), days, localSite) || !dates.includes(iso(day))) return;
                  setStart(day);
                }}
                defaultMonth={dates[0] ? new Date(`${dates[0]}T12:00:00`) : undefined}
                disabled={(date) => {
                  const day = iso(date);
                  if (installStartBlock(day, days, localSite)) return true;
                  return !dates.includes(day);
                }}
                dayTitles={(date) => dateTitle(iso(date), dates, days, localSite, loaded, longInstall)}
                className="mx-auto [--cell-size:2.75rem]"
              />
            </div>
            {contactEmail ? null : (
              <div className="mx-auto w-full max-w-xl space-y-2">
                <p className="text-sm">{missingCin7Email ? "Cin7 has no customer email on this order. Add one so the access form can be sent." : "Add the customer's email so the access form can be sent."}</p>
                <Field label="Customer email">
                  <Input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                </Field>
              </div>
            )}
            {choices.length > 1 ? (
              <fieldset className="mx-auto w-full max-w-xl space-y-1">
                <legend className="text-sm font-semibold">Maintenance and warranty</legend>
                {choices.map((choice) => (
                  <label key={choice.value} className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-2 text-sm hover:bg-muted">
                    <span className="flex items-center gap-2">
                      <input type="radio" name="warrantyOption" checked={option === choice.value} onChange={() => setOption(choice.value)} />
                      {choice.label}
                    </span>
                    <span className="tabular-nums">{choice.price == null ? "" : pounds(choice.price)}</span>
                  </label>
                ))}
              </fieldset>
            ) : null}
          </div>
        )}
        {booked ? null : (
          <DialogFooter>
            <Button type="button" disabled={!start || saving || !bookingEmailReady(contactEmail, email)} onClick={() => void confirm()}>{longInstall ? "Request dates" : "Confirm booking"}</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function dateTitle(day: string, free: string[], installDays: number, local: boolean, loaded: boolean, longInstall: boolean) {
  const blocked = installStartBlock(day, installDays, local);
  if (blocked) return blocked;
  if (!longInstall && loaded && !free.includes(day) && !isWeekend(day)) return "Crew unavailable";
  return undefined;
}

function warrantyChoices(prices: WarrantyPrices | null): { value: WarrantyChoice; label: string; price: number | null }[] {
  const choices: { value: WarrantyChoice; label: string; price: number | null }[] = [
    { value: "none", label: "No maintenance or warranty", price: null },
  ];
  if (!prices) return choices;
  const add = (value: WarrantyChoice, label: string, amount: number | null) => {
    if (amount != null && amount > 0) choices.push({ value, label, price: amount });
  };
  add("annual", "Annual maintenance", prices.annualPm);
  add("twice_yearly", "Twice-yearly maintenance", prices.twiceYearlyPm);
  add("extension", "5-year parts warranty", prices.extendedWarrantyOneOff);
  add("annual_bundle", "Year 1 bundle · annual maintenance", prices.annualBundleYear1);
  add("twice_yearly_bundle", "Year 1 bundle · twice-yearly maintenance", prices.twiceBundleYear1);
  return choices;
}
