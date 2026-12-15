"use client";

import { useState } from "react";
import { format } from "date-fns";
import { enGB } from "date-fns/locale";
import { useRouter } from "next/navigation";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/pulse/ui";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { listInstallClashes, moveInstall, setInstallStatus } from "@/features/sales/install-actions";
import { INSTALL_STATUSES, installStatusLabel, ukDateLabel } from "@/lib/installs/status-ui";
import { isWeekend } from "@/lib/pulse/booking-range";

export function InstallOpsControls({
  installId,
  status,
  startOn,
  endOn,
  canEdit,
}: {
  installId: string;
  status: string;
  startOn: string;
  endOn: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [nextStatus, setNextStatus] = useState(status);
  const [start, setStart] = useState<Date | undefined>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [clashes, setClashes] = useState<string[]>([]);
  if (!canEdit) return null;
  const options = status === "quoting"
    ? [["quoting", "Quoting"], ["cancelled", "Cancelled"]] as const
    : INSTALL_STATUSES;

  async function saveStatus() {
    if (status === "requested" && nextStatus === "form_sent") {
      setPending(true);
      setClashes(await listInstallClashes(installId));
      setPending(false);
      setConfirming(true);
      return;
    }
    await commit(nextStatus);
  }

  async function commit(value: string) {
    setPending(true);
    const result = await setInstallStatus(installId, value);
    setMessage(result.message);
    setPending(false);
    setConfirming(false);
    if (result.ok) router.refresh();
  }

  async function saveDates() {
    if (!start) return;
    const iso = dayIso(start);
    if (isWeekend(iso)) return;
    setPending(true);
    const result = await moveInstall(installId, iso);
    setMessage(result.message);
    setPending(false);
    if (result.ok) router.refresh();
  }

  return (
    <section className="rounded-3xl border border-line bg-card px-6 py-5 font-sans">
      <h2 className="font-display text-2xl">Change this install</h2>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div>
          <label className="text-sm font-semibold" htmlFor="install-status">Status</label>
          <select id="install-status" className="hover-card mt-2 h-11 w-full rounded-2xl border border-line bg-field px-3" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
            {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <Button className="mt-3" type="button" disabled={pending} onClick={() => void saveStatus()}>Update status</Button>
        </div>
        <div>
          <p className="text-sm font-semibold">Move dates</p>
          {start ? <p className="mt-1 text-sm">New start {format(start, "dd/MM/yyyy", { locale: enGB })}</p> : null}
          <Calendar
            mode="single"
            locale={enGB}
            weekStartsOn={1}
            selected={start}
            onSelect={(day) => {
              if (!day || isWeekend(dayIso(day))) return;
              setStart(day);
            }}
            disabled={(date) => isWeekend(dayIso(date))}
            className="mt-2"
          />
          <Button className="mt-3" type="button" disabled={pending || !start} onClick={() => void saveDates()}>Move dates</Button>
        </div>
      </div>
      {message ? <p className="mt-4 text-sm">{message}</p> : null}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="font-sans sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Are you sure you want to book this install for these dates?</DialogTitle>
          </DialogHeader>
          <p className="text-sm font-semibold">{ukDateLabel(startOn)} – {ukDateLabel(endOn)}</p>
          <p className="text-sm">{installStatusLabel("form_sent")}</p>
          {clashes.length > 0 ? (
            <ul className="space-y-1 rounded-2xl border border-red bg-red/10 p-3 text-sm font-semibold">
              {clashes.map((clash) => <li key={clash}>{clash}</li>)}
            </ul>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirming(false)}>Cancel</Button>
            <Button type="button" disabled={pending} onClick={() => void commit("form_sent")}>Book install</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function dayIso(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
