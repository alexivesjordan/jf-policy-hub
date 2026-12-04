import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recoveryCodeHash } from "@/lib/two-step-recovery";
import { generateRecoveryCodes } from "@/lib/two-step-wizard";

export async function POST() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });

  const codes = generateRecoveryCodes();
  const hashes = codes.map((code) => recoveryCodeHash(code));
  const { error } = await supabase.rpc("two_step_recovery_store", { p_hashes: hashes });
  if (error) {
    const text = error.message ?? "";
    if (text.includes("already saved")) return NextResponse.json({ ok: true, already: true, codes: null });
    if (text.includes("authenticator")) return NextResponse.json({ ok: false, message: "Finish the authenticator step first." }, { status: 409 });
    return NextResponse.json({ ok: false, message: "Recovery codes could not be saved." }, { status: 400 });
  }
  return NextResponse.json({ ok: true, already: false, codes });
}
