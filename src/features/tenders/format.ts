import { formatUkDate } from "@/features/radar/present";

export function moneyLabel(value: number | null, currency = "GBP") {
  if (value == null || !Number.isFinite(value)) return "";
  const code = /^[A-Z]{3}$/.test(currency) ? currency : "GBP";
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: code, maximumFractionDigits: 0 }).format(value);
  } catch {
    return "";
  }
}

export function dateLabel(value: string | null) {
  if (!value) return "";
  const formatted = formatUkDate(value);
  return formatted === "Not published" ? "" : formatted;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const letters = parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
  return letters || "?";
}
