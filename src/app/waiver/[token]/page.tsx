import { Suspense } from "react";
import { connection } from "next/server";
import { BoltingWaiverSign } from "@/components/bolting-waiver-sign";
import { loadBoltingWaiver } from "@/features/waiver/actions";

export const metadata = { title: "Bolting-down waiver" };

export default function WaiverPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<WaiverFallback />}>
      <WaiverContent params={params} />
    </Suspense>
  );
}

function WaiverFallback() {
  return (
    <main className="mx-auto min-h-screen max-w-lg bg-paper px-4 py-8">
      <Brand />
      <h1 className="font-display mt-3 text-4xl">Bolting-down waiver</h1>
    </main>
  );
}

async function WaiverContent({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const waiver = await loadBoltingWaiver(token);
  if (waiver.state === "invalid") return <Invalid />;
  return (
    <main className="mx-auto min-h-screen max-w-lg bg-paper px-4 py-8">
      <Brand />
      <h1 className="font-display mt-3 text-4xl">Bolting-down waiver</h1>
      <div className="mt-6">
        {waiver.state === "signed" ? (
          <BoltingWaiverSign token={token} body="" signed={{ signerName: waiver.signerName, signedAt: waiver.signedAt }} />
        ) : (
          <BoltingWaiverSign token={token} body={waiver.body} />
        )}
      </div>
    </main>
  );
}

function Brand() {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-grey">Jordan Fitness</p>
      <p className="font-display text-2xl text-ink">Jordan Pulse</p>
    </div>
  );
}

function Invalid() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center bg-paper px-4">
      <Brand />
      <h1 className="font-display mt-4 text-4xl">That link is not valid</h1>
      <p className="mt-3 text-ink/70">Ask Jordan Fitness for a new waiver link.</p>
    </main>
  );
}
