"use client";

import { useState } from "react";
import { Button, TextArea } from "@/components/pulse/ui";
import { saveBoltingWaiverTemplate } from "@/features/sales/waiver-template";

export function BoltingWaiverSettings({
  version,
  body,
  locked,
}: {
  version: number;
  body: string;
  locked: boolean;
}) {
  const [text, setText] = useState(body);
  const [shownVersion, setShownVersion] = useState(version);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        void saveBoltingWaiverTemplate(text).then((result) => {
          setMessage(result.message);
          if (result.version) setShownVersion(result.version);
          setPending(false);
        });
      }}
    >
      <label className="block space-y-1.5">
        <span className="block text-sm font-semibold">Bolting waiver · version {shownVersion}</span>
        <TextArea value={text} disabled={locked} onChange={(event) => setText(event.target.value)} />
      </label>
      {locked ? null : (
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving..." : "Save"}</Button>
      )}
      {message ? <p role="status" className="text-sm">{message}</p> : null}
    </form>
  );
}
