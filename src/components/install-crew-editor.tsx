"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/pulse/ui";
import { saveInstallResources } from "@/features/sales/install-actions";

type Choice = { id: string; name: string };

export function InstallCrewEditor({
  installId,
  installers,
  vans,
  selected,
  canEdit,
}: {
  installId: string;
  installers: Choice[];
  vans: Choice[];
  selected: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState(selected);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  if (!canEdit) return null;

  function toggle(id: string) {
    setPicked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function save() {
    setPending(true);
    const result = await saveInstallResources(installId, picked);
    setMessage(result.message);
    setPending(false);
    if (result.ok) router.refresh();
  }

  return (
    <section className="rounded-3xl border border-line bg-card px-6 py-5 font-sans">
      <h2 className="font-display text-2xl">Crew</h2>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <ChoiceList label="Installers" choices={installers} picked={picked} onToggle={toggle} />
        <ChoiceList label="Vehicles" choices={vans} picked={picked} onToggle={toggle} />
      </div>
      <Button className="mt-4" type="button" disabled={pending} onClick={() => void save()}>Save crew</Button>
      {message ? <p className="mt-3 text-sm font-semibold">{message}</p> : null}
    </section>
  );
}

function ChoiceList({
  label,
  choices,
  picked,
  onToggle,
}: {
  label: string;
  choices: Choice[];
  picked: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{label}</legend>
      {choices.length === 0 ? <p className="mt-2 text-sm">None</p> : (
        <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
          {choices.map((choice) => (
            <li key={choice.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 text-sm hover:bg-muted">
                <input type="checkbox" checked={picked.includes(choice.id)} onChange={() => onToggle(choice.id)} />
                <span>{choice.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
