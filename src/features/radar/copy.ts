export type ShownFactor = { key: string; label: string; points: number; reason: string };

export function factorsMatchScore(factors: { points: number }[], score: number) {
  if (!factors.length) return score === 0;
  const sum = factors.reduce((total, factor) => total + (Number.isFinite(factor.points) ? factor.points : 0), 0);
  return Math.max(0, Math.min(100, sum)) === score;
}

/** One label, and a detail only when it adds something. */
export function presentFactor(factor: ShownFactor) {
  let label = factor.label.trim() || "Factor";
  let detail = factor.reason.trim();
  const keyword = /^keyword:\s*(.+)$/i.exec(label);
  if (keyword) {
    label = "Keyword";
    if (!detail || detail.toLowerCase() === factor.label.trim().toLowerCase()) detail = keyword[1] ?? "";
  }
  if (detail.toLowerCase() === label.toLowerCase()) detail = "";
  return { key: factor.key || label, label, detail, points: Number.isFinite(factor.points) ? factor.points : 0 };
}

/** Summary keeps the full description. It is omitted when that text is already the headline. */
export function summaryCopy(headline: string, scope: string | null | undefined, description: string | null | undefined) {
  const head = headline.replace(/\s+/g, " ").trim().toLowerCase();
  const full = description?.replace(/\s+/g, " ").trim() ?? "";
  const brief = scope?.replace(/\s+/g, " ").trim() ?? "";
  if (full && full.toLowerCase() !== head) return full;
  if (brief && brief.toLowerCase() !== head) return brief;
  return "";
}
