"use server";

import { headers } from "next/headers";
import { messageFromError } from "@/lib/errors";
import { buildBoltingWaiverPdf } from "@/lib/installs/bolting-waiver-pdf";
import { hashPulseToken } from "@/lib/pulse/token-hash";
import { createAdminClient } from "@/lib/supabase/admin";

export type WaiverSignState = {
  ok: boolean;
  message: string;
  signerName?: string;
  signedAt?: string;
} | null;

export async function loadBoltingWaiver(token: string) {
  const hash = hashPulseToken(token);
  const admin = createAdminClient();
  if (!hash || !admin) return { state: "invalid" as const };
  const preview = await admin.rpc("bolting_waiver_preview", { p_token_hash: hash });
  if (preview.error || !preview.data || typeof preview.data !== "object") return { state: "invalid" as const };
  const row = preview.data as {
    state?: string;
    body?: string;
    version?: number;
    signerName?: string;
    signedAt?: string;
  };
  if (row.state === "open" && row.body) return { state: "open" as const, body: row.body, version: row.version ?? 1 };
  if (row.state === "signed") {
    return {
      state: "signed" as const,
      signerName: row.signerName ?? "",
      signedAt: row.signedAt ?? "",
    };
  }
  return { state: "invalid" as const };
}

export async function signBoltingWaiver(_prev: WaiverSignState, formData: FormData): Promise<WaiverSignState> {
  const token = String(formData.get("token") ?? "");
  const name = String(formData.get("name") ?? "");
  const agreed = formData.get("agreed") === "on" || formData.get("agreed") === "yes";
  const hash = hashPulseToken(token);
  if (!hash) return { ok: false, message: "That link is not valid." };
  if (!agreed) return { ok: false, message: "Agree to the waiver before signing." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "That link is not valid." };
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || headerList.get("x-real-ip") || "";
  const signed = await admin.rpc("bolting_waiver_sign", {
    p_token_hash: hash,
    p_name: name,
    p_agreed: true,
    p_ip: ip,
    p_user_agent: headerList.get("user-agent") || "",
  });
  if (signed.error) return { ok: false, message: messageFromError(signed.error, "Could not sign the waiver.") };
  const row = (signed.data ?? {}) as {
    signerName?: string;
    signedAt?: string;
    installId?: string;
    orderNumber?: string;
    body?: string;
    version?: number;
    ip?: string;
  };
  if (row.installId && row.body && row.signedAt) {
    await storeSignedWaiverPdf({
      tokenHash: hash,
      installId: row.installId,
      body: row.body,
      signerName: row.signerName ?? name.trim(),
      signedAt: row.signedAt,
      ip: row.ip ?? ip,
      orderNumber: row.orderNumber ?? "",
      version: row.version ?? 1,
    });
  }
  return { ok: true, message: "Waiver signed.", signerName: row.signerName ?? name.trim(), signedAt: row.signedAt ?? "" };
}

async function storeSignedWaiverPdf(input: {
  tokenHash: string;
  installId: string;
  body: string;
  signerName: string;
  signedAt: string;
  ip: string;
  orderNumber: string;
  version: number;
}) {
  const admin = createAdminClient();
  if (!admin) return;
  const bytes = await buildBoltingWaiverPdf(input);
  const path = `${input.installId}/signed.pdf`;
  const uploaded = await admin.storage.from("bolting-waivers").upload(path, bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (uploaded.error) {
    console.error("Waiver PDF was not stored", uploaded.error.message);
    return;
  }
  const stored = await admin.rpc("bolting_waiver_store_document", { p_token_hash: input.tokenHash, p_path: path });
  if (stored.error) console.error("Waiver PDF path was not saved", stored.error.code);
}
