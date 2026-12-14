import type { LibraryDisplayStatus, LibraryStatus } from "@/features/tenders/model";
import { asDay, daysUntil } from "@/features/tenders/dates";

const MATCHERS: Record<string, (title: string) => boolean> = {
  "health-safety": (title) => /health\s*&\s*safety|health and safety/i.test(title),
  "data-protection": (title) => /data protection/i.test(title),
  complaints: (title) => /complaint/i.test(title),
  "business-continuity": (title) => /business continuity/i.test(title),
  environment: (title) => /\benvironment/i.test(title),
};

export function displayLibraryStatus(status: LibraryStatus, expiry: string | null, today: string): LibraryDisplayStatus {
  if (status !== "current") return status;
  const days = daysUntil(today, asDay(expiry));
  if (days != null && days <= 30) return "expiring";
  return "current";
}

export type PolicyHit = { id: string; title: string; status: string };

export function matchPolicy(matchKey: string | null, policies: PolicyHit[]) {
  if (!matchKey) return null;
  const test = MATCHERS[matchKey];
  if (!test) return null;
  const rank = (status: string) => (status === "active" ? 0 : status === "draft" ? 1 : 2);
  return policies
    .filter((policy) => policy.status !== "archived" && test(policy.title))
    .sort((a, b) => rank(a.status) - rank(b.status) || a.title.length - b.title.length)[0] ?? null;
}

export function safeStorageName(original: string) {
  const base = (original.split(/[/\\]/).pop() ?? "file").normalize("NFKD");
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").replace(/-\./g, ".").slice(0, 160);
  return cleaned || "file";
}

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  txt: "text/plain",
};

export function mimeForName(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return MIME[ext] ?? null;
}
