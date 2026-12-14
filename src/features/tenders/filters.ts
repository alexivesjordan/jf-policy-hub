import { isSourceKind, isStage, type SourceKind, type Stage } from "@/features/tenders/model";

export const SORTS = ["updated", "name", "buyer", "stage", "assignee", "value", "deadline", "award"] as const;
export type TenderSort = (typeof SORTS)[number];

export type TenderFilters = {
  q: string;
  assignee: string;
  stages: Stage[];
  due: boolean;
  source: "" | SourceKind;
  sort: TenderSort;
  dir: "asc" | "desc";
  page: number;
};

export function parseTenderFilters(params: Record<string, string | string[] | undefined>, userId: string): TenderFilters {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  };
  const stages = one("stage").split(",").map((item) => item.trim()).filter(isStage);
  const sort = one("sort");
  const assigneeRaw = one("assignee");
  const assignee = assigneeRaw === "me" ? userId : assigneeRaw;
  const source = one("source");
  const page = Number(one("page"));
  return {
    q: one("q").slice(0, 120),
    assignee,
    stages,
    due: one("due") === "soon",
    source: isSourceKind(source) ? source : "",
    sort: (SORTS as readonly string[]).includes(sort) ? sort as TenderSort : "updated",
    dir: one("dir") === "asc" ? "asc" : "desc",
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
  };
}

export function filterQuery(filters: TenderFilters, userId: string) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.assignee === userId) params.set("assignee", "me");
  else if (filters.assignee) params.set("assignee", filters.assignee);
  if (filters.stages.length) params.set("stage", filters.stages.join(","));
  if (filters.due) params.set("due", "soon");
  if (filters.source) params.set("source", filters.source);
  if (filters.sort !== "updated") params.set("sort", filters.sort);
  if (filters.dir !== "desc") params.set("dir", filters.dir);
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}
