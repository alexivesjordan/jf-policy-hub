import { describe, expect, it } from "vitest";
import { KANBAN_COLUMN_CLASS } from "@/components/install-calendar-views";
import { KANBAN_COLUMNS } from "@/lib/installs/access-ui";

describe("install kanban columns", () => {
  it("keeps a fixed minimum and grows into free space", () => {
    expect(KANBAN_COLUMNS.map(([id]) => id)).toContain("qc");
    expect(KANBAN_COLUMN_CLASS).toContain("min-w-64");
    expect(KANBAN_COLUMN_CLASS).toContain("flex-1");
    expect(KANBAN_COLUMN_CLASS).not.toContain("md:w-auto");
    expect(KANBAN_COLUMN_CLASS).not.toContain("shrink-0");
  });
});
