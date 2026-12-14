const INSERT_TAGS = new Set(["tender", "planning", "award", "contract"]);

export function noticeKey(notice: { source: string; noticeId: string }) {
  return `${notice.source}:${notice.noticeId}`;
}

export function ocidKey(notice: { source: string; ocid: string | null }) {
  return notice.ocid ? `${notice.source}:${notice.ocid}` : "";
}

export function procurementCanInsert(tags: string[]) {
  return tags.some((tag) => INSERT_TAGS.has(tag.toLowerCase()));
}

/** One row per source and notice id. A later publication replaces an earlier copy in the same batch. */
export function dedupeNotices<T extends { source: string; noticeId: string; publishedAt: string | null }>(items: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const item of items) {
    if (!item.noticeId || !item.source) continue;
    const key = noticeKey(item);
    const previous = byKey.get(key);
    if (!previous || (item.publishedAt ?? "") >= (previous.publishedAt ?? "")) byKey.set(key, item);
  }
  return [...byKey.values()];
}

/** One procurement per source and ocid. A later release supplies the fields. Insert is allowed when any release in the group is a base notice. */
export function collapseByOcid<T extends { source: string; noticeId: string; ocid: string | null; publishedAt: string | null; tags: string[] }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const item of dedupeNotices(items)) {
    const key = item.ocid ? ocidKey(item) : noticeKey(item);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.values()].map((group) => {
    const notice = group.reduce((best, item) => ((item.publishedAt ?? "") >= (best.publishedAt ?? "") ? item : best));
    return { notice, canInsert: group.some((item) => procurementCanInsert(item.tags)) };
  });
}
