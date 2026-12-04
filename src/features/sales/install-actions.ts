"use server";

import { canUseOperations, canUseSales } from "@/lib/access";
import { getCurrentProfile, requireOperationsUser, requireSalesUser } from "@/lib/auth";
import { cin7IsConnected, getCin7Client } from "@/lib/cin7/client";
import { moneySame, orderMoneyChanged, type OrderMoney, type PricedLine } from "@/lib/installs/quote-price-check";
import { serviceReconcileFromCin7 } from "@/lib/quotes/ingest";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { messageFromError } from "@/lib/errors";
import { canCancelInstall, canManageInstall, closedInstallMessage } from "@/lib/installs/access-auth";
import { issueInstallAccess } from "@/lib/installs/issue-access";
import { kitFollowUpFrom, type KitFollowUp } from "@/lib/installs/kit-follow-up";
import { dropWeekendStarts } from "@/lib/pulse/install-booking";
import { createClient } from "@/lib/supabase/server";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f-]{36}$/i;

export type InstallActionResult = {
  ok: boolean;
  message: string;
  dates?: string[];
  install?: Record<string, unknown> | null;
  installs?: Record<string, unknown>[];
  path?: string;
  needsReconfirm?: boolean;
  currentPrice?: number | null;
  reprice?: boolean;
};

async function requireInstallReader() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  if (!canUseSales(profile) && !canUseOperations(profile)) redirect("/no-access");
  return profile;
}

async function withSignedMedia(install: Record<string, unknown> | null) {
  if (!install || !install.access || typeof install.access !== "object") return install;
  const access = install.access as { media?: { bucket?: string; path?: string; url?: string | null }[] };
  if (!Array.isArray(access.media) || access.media.length === 0) return install;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  if (!admin) return install;
  access.media = await Promise.all(
    access.media.map(async (item) => {
      if (!item.bucket || !item.path) return item;
      const signed = await admin.storage.from(item.bucket).createSignedUrl(item.path, 60 * 10);
      return { ...item, url: signed.data?.signedUrl ?? null };
    }),
  );
  return install;
}

function datesFrom(data: unknown) {
  if (!Array.isArray(data)) return [];
  return dropWeekendStarts(data.map((day) => String(day).slice(0, 10)).filter((day) => DAY.test(day)));
}

async function freshDates(quoteId: string, from: string, to: string) {
  const supabase = await createClient();
  const listed = await supabase.rpc("install_available_starts", { p_quote_id: quoteId, p_from: from, p_to: to });
  return datesFrom(listed.data);
}

export async function listInstallStartDates(quoteId: string, from: string, to: string): Promise<InstallActionResult> {
  await requireInstallReader();
  if (!ID.test(quoteId) || !DAY.test(from) || !DAY.test(to)) {
    return { ok: false, message: "Choose the quote and a date range.", dates: [] };
  }
  const supabase = await createClient();
  const listed = await supabase.rpc("install_available_starts", { p_quote_id: quoteId, p_from: from, p_to: to });
  if (listed.error) return { ok: false, message: messageFromError(listed.error, "Could not read available dates."), dates: [] };
  return { ok: true, message: "", dates: datesFrom(listed.data) };
}

type QuoteSnapshot = OrderMoney & {
  orderNumber: string;
  installPrice: number | null;
  source: string | null;
  cin7CustomerId: string | null;
  rawLines: unknown;
};

function numberOrNull(value: unknown) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function linesFrom(value: unknown): PricedLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const line = item as Record<string, unknown>;
    return [{ sku: String(line.sku ?? ""), qty: Number(line.qty ?? 0), lineNet: numberOrNull(line.lineNet) }];
  });
}

function snapshotFrom(value: unknown): QuoteSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const orderNumber = String(row.orderNumber ?? "").trim();
  if (!orderNumber) return null;
  return {
    orderNumber,
    installPrice: numberOrNull(row.installPrice),
    goodsNet: numberOrNull(row.goodsNet),
    orderNet: numberOrNull(row.orderNet),
    lines: linesFrom(row.lines),
    rawLines: row.lines ?? [],
    source: row.source == null ? null : String(row.source),
    cin7CustomerId: row.cin7CustomerId == null ? null : String(row.cin7CustomerId),
  };
}

export async function bookInstall(
  quoteId: string,
  startDate: string,
  warrantyOption = "none",
  contactEmail = "",
  shownPrice: number | null = null,
): Promise<InstallActionResult> {
  await requireSalesUser();
  if (!ID.test(quoteId) || !DAY.test(startDate)) {
    return { ok: false, message: "Choose a start date.", dates: [] };
  }
  const supabase = await createClient();
  const loaded = await supabase.rpc("install_quote_booking_snapshot", { p_quote: quoteId });
  const snapshot = snapshotFrom(loaded.data);
  if (loaded.error || !snapshot) {
    return { ok: false, message: messageFromError(loaded.error, "Price the order before booking."), dates: [] };
  }
  if (cin7IsConnected() && (snapshot.source === "cin7" || (snapshot.source == null && snapshot.cin7CustomerId))) {
    try {
      const live = await getCin7Client().getQuote(snapshot.orderNumber);
      if (!live) return { ok: false, message: "No Cin7 sale has that order number.", reprice: true, dates: [] };
      const reconcile = serviceReconcileFromCin7(live);
      const current: OrderMoney = {
        goodsNet: reconcile.goodsNet,
        orderNet: reconcile.orderNet,
        lines: live.lines.map((line) => ({ sku: line.sku ?? "", qty: line.qty, lineNet: line.lineNet ?? null })),
      };
      if (orderMoneyChanged(snapshot, current)) {
        return { ok: false, message: "The Cin7 order changed. Price it again, then book.", reprice: true, dates: [] };
      }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Could not read that Cin7 order.", dates: [] };
    }
  }
  if (!moneySame(shownPrice, snapshot.installPrice)) {
    return {
      ok: false,
      message: "The price changed. Review it, then book again.",
      needsReconfirm: true,
      currentPrice: snapshot.installPrice,
      dates: [],
    };
  }
  const prepared = await supabase.rpc("install_prepare_quote_email", {
    p_quote: quoteId,
    p_email: contactEmail.trim() || null,
  });
  if (prepared.error) {
    return { ok: false, message: messageFromError(prepared.error, "Could not save that email."), dates: [] };
  }
  if (typeof prepared.data !== "string" || !prepared.data.trim()) {
    return {
      ok: false,
      message: "Add the customer's email before booking. Cin7 did not have one, so the access form cannot be sent.",
      dates: [],
    };
  }
  const booked = await supabase.rpc("install_book", {
    p_quote_id: quoteId,
    p_start: startDate,
    p_warranty: warrantyOption,
    p_expected: {
      installPrice: snapshot.installPrice,
      goodsNet: snapshot.goodsNet,
      orderNet: snapshot.orderNet,
      lines: snapshot.rawLines,
    },
  });
  if (booked.error) {
    const message = messageFromError(booked.error, "Could not book that install.");
    if (message.startsWith("The price changed")) {
      return { ok: false, message, needsReconfirm: true, currentPrice: snapshot.installPrice, dates: [] };
    }
    const from = startDate;
    const to = new Date(new Date(`${startDate}T12:00:00Z`).getTime() + 21 * 86400000).toISOString().slice(0, 10);
    const dates = message.includes("no longer free") ? await freshDates(quoteId, from, to) : [];
    return { ok: false, message, dates };
  }
  const install = (booked.data ?? null) as { id?: string; alreadyBooked?: boolean; contactEmail?: string | null; endOn?: string | null } | null;
  if (install?.alreadyBooked) {
    return { ok: true, message: "Install booked.", install };
  }
  const remembered = await supabase.rpc("install_remember_booked_segment", { p_quote: quoteId });
  if (remembered.error) console.error("Customer segment was not saved", remembered.error);
  let message = "Install booked.";
  if (install?.id) {
    try {
      const access = await issueInstallAccess({ id: install.id, contactEmail: install.contactEmail, endOn: String(install.endOn ?? "").slice(0, 10) || null });
      if (!access.sent) message = "Install booked. The access form was not emailed.";
    } catch (error) {
      console.error("Access link was not sent", error);
      message = "Install booked. The access form was not emailed.";
    }
  }
  return {
    ok: true,
    message,
    install: (booked.data ?? null) as Record<string, unknown> | null,
  };
}

export async function setInstallContactEmail(installId: string, email: string): Promise<InstallActionResult> {
  await requireInstallReader();
  if (!ID.test(installId)) return { ok: false, message: "That install was not found." };
  const supabase = await createClient();
  const loaded = await supabase.rpc("install_read", { p_id: installId });
  const row = loaded.data as { endOn?: string; contactEmail?: string; status?: string } | null;
  const closed = closedInstallMessage(row?.status);
  if (closed) return { ok: false, message: closed };
  const saved = await supabase.rpc("install_set_contact_email", { p_install: installId, p_email: email });
  if (saved.error) return { ok: false, message: messageFromError(saved.error, "Could not save that email.") };
  try {
    const access = await issueInstallAccess({ id: installId, contactEmail: email, endOn: String(row?.endOn ?? "").slice(0, 10) || null });
    if (!access.sent) return { ok: true, message: "Email saved. The access form was not emailed. Copy the link from the install.", path: access.path ?? undefined };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "The email was saved, but the access form was not sent." };
  }
  return { ok: true, message: "Access form sent." };
}

async function managedInstall(installId: string) {
  const profile = await requireInstallReader();
  if (!ID.test(installId)) return { ok: false as const, message: "That install was not found." };
  const supabase = await createClient();
  const loaded = await supabase.rpc("install_read", { p_id: installId });
  if (loaded.error || !loaded.data) return { ok: false as const, message: messageFromError(loaded.error, "That install was not found.") };
  const row = loaded.data as { bookingRepId?: string | null; contactEmail?: string | null; endOn?: string; status?: string };
  if (!canManageInstall(profile, row.bookingRepId)) {
    return { ok: false as const, message: "You cannot change that install." };
  }
  return { ok: true as const, row };
}

export async function resendInstallAccess(installId: string): Promise<InstallActionResult> {
  const managed = await managedInstall(installId);
  if (!managed.ok) return managed;
  const closed = closedInstallMessage(managed.row.status);
  if (closed) return { ok: false, message: closed };
  if (!managed.row.contactEmail) return { ok: false, message: "Add the customer's email first." };
  try {
    const access = await issueInstallAccess({
      id: installId,
      contactEmail: managed.row.contactEmail,
      endOn: String(managed.row.endOn ?? "").slice(0, 10) || null,
    });
    if (!access.sent) {
      return { ok: true, message: "A new link was created, but the email was not sent. Copy it from the install.", path: access.path ?? undefined };
    }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not send a new access link." };
  }
  return { ok: true, message: "A new access link was sent. The previous link no longer works." };
}

export async function copyInstallAccessLink(installId: string): Promise<InstallActionResult> {
  const managed = await managedInstall(installId);
  if (!managed.ok) return managed;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Supabase is not configured." };
  const existing = await admin.rpc("install_latest_access_path", { p_install: installId });
  const path = typeof existing.data === "string" ? existing.data : "";
  if (existing.error || !path) return { ok: false, message: "There is no access link to copy yet." };
  return { ok: true, message: "Current access link.", path };
}

export async function listInstalls(from: string, to: string, mine = false): Promise<InstallActionResult> {
  await requireInstallReader();
  if (!DAY.test(from) || !DAY.test(to)) return { ok: false, message: "Choose a date range.", installs: [] };
  const supabase = await createClient();
  const listed = await supabase.rpc("install_calendar", { p_from: from, p_to: to, p_mine: mine });
  if (listed.error) return { ok: false, message: messageFromError(listed.error, "Could not read installs."), installs: [] };
  const rows = Array.isArray(listed.data) ? (listed.data as Record<string, unknown>[]) : [];
  return { ok: true, message: "", installs: rows };
}

export async function readKitFollowUp(installId: string): Promise<KitFollowUp | null> {
  if (!ID.test(installId)) return null;
  const supabase = await createClient();
  const loaded = await supabase.rpc("install_kit_follow_up", { p_id: installId });
  if (loaded.error) return null;
  return kitFollowUpFrom(loaded.data);
}

export async function readInstall(installId: string): Promise<InstallActionResult> {
  await requireInstallReader();
  if (!ID.test(installId)) return { ok: false, message: "That install was not found." };
  const supabase = await createClient();
  const loaded = await supabase.rpc("install_read", { p_id: installId });
  if (loaded.error) return { ok: false, message: messageFromError(loaded.error, "That install was not found.") };
  return { ok: true, message: "", install: await withSignedMedia((loaded.data ?? null) as Record<string, unknown> | null) };
}

export async function moveInstall(installId: string, startDate: string): Promise<InstallActionResult> {
  await requireOperationsUser();
  if (!ID.test(installId) || !DAY.test(startDate)) return { ok: false, message: "Choose a start date.", dates: [] };
  const supabase = await createClient();
  const moved = await supabase.rpc("install_move", { p_id: installId, p_start: startDate });
  if (moved.error) {
    return { ok: false, message: messageFromError(moved.error, "Could not move that install."), dates: [] };
  }
  return { ok: true, message: "Install dates updated.", install: (moved.data ?? null) as Record<string, unknown> | null };
}

export async function installProposalUrl(path: unknown) {
  await requireInstallReader();
  if (typeof path !== "string" || !path) return null;
  if (path.startsWith("https://") || path.startsWith("http://")) return path;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  if (!admin) return null;
  const signed = await admin.storage.from("service-proposals").createSignedUrl(path, 60 * 10);
  return signed.data?.signedUrl ?? null;
}

export async function cancelInstall(installId: string, reason: string): Promise<InstallActionResult> {
  const profile = await requireSalesUser();
  if (!ID.test(installId)) return { ok: false, message: "That install was not found." };
  const trimmed = reason.trim();
  if (trimmed.length < 3 || trimmed.length > 500) return { ok: false, message: "Add a reason of 3 to 500 characters." };
  const supabase = await createClient();
  const loaded = await supabase.rpc("install_read", { p_id: installId });
  if (loaded.error || !loaded.data) return { ok: false, message: messageFromError(loaded.error, "That install was not found.") };
  const row = loaded.data as { bookingRepId?: string | null; status?: string; stage?: string };
  const office = await supabase.rpc("orbit_office_context");
  const engineer = (office.data as { ops_role?: string } | null)?.ops_role === "installer";
  if (!canCancelInstall({
    profile,
    bookingRepId: row.bookingRepId,
    status: String(row.status ?? ""),
    stage: String(row.stage ?? ""),
    fieldEngineer: engineer,
  })) {
    return { ok: false, message: "You cannot cancel that install." };
  }
  const cancelled = await supabase.rpc("install_cancel", { p_id: installId, p_reason: trimmed });
  if (cancelled.error) return { ok: false, message: messageFromError(cancelled.error, "Could not cancel that install.") };
  return { ok: true, message: "Install cancelled.", install: (cancelled.data ?? null) as Record<string, unknown> | null };
}

export async function listVisitPhotos(installId: string): Promise<{ id: string; kind: string; url: string | null }[]> {
  await requireInstallReader();
  if (!ID.test(installId)) return [];
  const supabase = await createClient();
  const listed = await supabase.rpc("install_visit_photos", { p_install: installId });
  if (listed.error || !Array.isArray(listed.data)) return [];
  const admin = (await import("@/lib/supabase/admin")).createAdminClient();
  const rows = listed.data as { id?: string; kind?: string; bucket?: string; path?: string }[];
  return Promise.all(rows.flatMap((row) => {
    const id = String(row.id ?? "");
    if (!id) return [];
    return [{
      id,
      kind: String(row.kind ?? "equipment"),
      url: null as string | null,
      bucket: row.bucket,
      path: row.path,
    }];
  }).map(async (row) => {
    if (!admin || !row.bucket || !row.path) return { id: row.id, kind: row.kind, url: null };
    const signed = await admin.storage.from(row.bucket).createSignedUrl(row.path, 60 * 10);
    return { id: row.id, kind: row.kind, url: signed.data?.signedUrl ?? null };
  }));
}

export async function listArchivedInstalls(query: string): Promise<InstallActionResult> {
  await requireInstallReader();
  const supabase = await createClient();
  const listed = await supabase.rpc("install_list_archived", { p_query: query.trim() });
  if (listed.error) return { ok: false, message: messageFromError(listed.error, "Could not read archived installs."), installs: [] };
  const rows = Array.isArray(listed.data) ? (listed.data as Record<string, unknown>[]) : [];
  return { ok: true, message: "", installs: rows };
}

export async function restoreArchivedInstall(formData: FormData): Promise<void> {
  await requireInstallReader();
  const installId = String(formData.get("id") ?? "");
  if (!ID.test(installId)) return;
  const supabase = await createClient();
  const restored = await supabase.rpc("install_restore", { p_id: installId });
  if (restored.error) return;
  revalidatePath("/sales/installs");
  revalidatePath("/sales/installs/archive");
  revalidatePath("/operations/installs");
  revalidatePath("/operations/installs/archive");
}

export async function setInstallStatus(installId: string, status: string): Promise<InstallActionResult> {
  await requireOperationsUser();
  if (!ID.test(installId)) return { ok: false, message: "That install was not found." };
  const supabase = await createClient();
  const updated = await supabase.rpc("install_set_status", { p_id: installId, p_status: status });
  if (updated.error) return { ok: false, message: messageFromError(updated.error, "Could not update that install.") };
  return { ok: true, message: "Install updated.", install: (updated.data ?? null) as Record<string, unknown> | null };
}
