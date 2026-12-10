import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { DEVICE_COOKIE, DEVICE_MAX_AGE, newDeviceHash } from "@/lib/two-step-device";

export async function POST() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false }, { status: 401 });

  const store = await cookies();
  let hash = store.get(DEVICE_COOKIE)?.value ?? "";
  let minted = false;
  if (hash.length < 16) {
    hash = newDeviceHash();
    minted = true;
  }
  const { data: due } = await supabase.rpc("two_step_due");
  if (due === true) return NextResponse.json({ ok: false }, { status: 409 });
  const { error } = await supabase.rpc("trust_device", { p_hash: hash });
  if (error) return NextResponse.json({ ok: false }, { status: 409 });

  const response = NextResponse.json({ ok: true });
  if (minted) {
    response.cookies.set(DEVICE_COOKIE, hash, {
      path: "/",
      maxAge: DEVICE_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  return response;
}
