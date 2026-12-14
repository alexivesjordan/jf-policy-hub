import { connection } from "next/server";
import { authorisedCron } from "@/features/radar/cron-auth";
import { DEFAULT_LOOKBACK_DAYS } from "@/features/radar/feed";
import { runRadarIngest, runRadarRecompute, runRadarScreen } from "@/features/radar/run";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (!authorisedCron(request.headers.get("authorization"), secret)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return Response.json({ ok: false }, { status: 503 });
  const lookback = Number(process.env.RADAR_LOOKBACK_DAYS ?? String(DEFAULT_LOOKBACK_DAYS));
  const source = new URL(request.url).searchParams.get("source");
  try {
    if (new URL(request.url).searchParams.get("recompute") === "1") {
      const result = await runRadarRecompute(admin);
      return Response.json({ ok: true, ...result });
    }
    if (source === "screen") {
      const result = await runRadarScreen(admin);
      return Response.json({ ok: true, ...result });
    }
    const part = source === "tenders" || source === "planit" ? source : "all";
    const result = await runRadarIngest(admin, { lookbackDays: lookback, part });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("Radar ingest failed", error instanceof Error ? error.message : "error");
    return Response.json({ ok: false }, { status: 502 });
  }
}
