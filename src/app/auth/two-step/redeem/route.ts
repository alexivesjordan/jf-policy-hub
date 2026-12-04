import { NextResponse } from "next/server";

export function POST() {
  return NextResponse.json({ ok: false, error: "gone" }, { status: 410 });
}
