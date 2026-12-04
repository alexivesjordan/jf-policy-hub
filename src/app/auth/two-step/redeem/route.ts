import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recoveryCodeHash } from "@/lib/two-step-recovery";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "network" }, { status: 401 });

  let code = "";
  try {
    const body = (await request.json()) as { code?: unknown };
    code = typeof body.code === "string" ? body.code : "";
  } catch {
    return NextResponse.json({ ok: false, error: "wrong" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("two_step_recovery_redeem", { p_hash: recoveryCodeHash(code) });
  if (error) {
    const text = error.message ?? "";
    if (text.includes("Too many")) return NextResponse.json({ ok: false, error: "locked" }, { status: 429 });
    return NextResponse.json({ ok: false, error: "network" }, { status: 400 });
  }
  if (data !== true) return NextResponse.json({ ok: false, error: "wrong" }, { status: 400 });
  return NextResponse.json({ ok: true, aal2: false });
}
