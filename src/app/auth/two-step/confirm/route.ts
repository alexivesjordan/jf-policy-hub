import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
  const { error } = await supabase.rpc("two_step_recovery_confirm");
  if (error) return NextResponse.json({ ok: false, message: "Those codes could not be confirmed." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
