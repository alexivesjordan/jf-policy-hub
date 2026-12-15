import { describe, expect, it } from "vitest";
import { deleteUnavailableReason, roleNeedsManager, WORKSPACE_ROLE_OPTIONS } from "./workspace-roles";

describe("workspace roles", () => {
  it("offers owner, admin, manager, member, and guest", () => {
    expect(WORKSPACE_ROLE_OPTIONS.map(([value]) => value)).toEqual(["owner", "admin", "manager", "member", "guest"]);
  });

  it("asks for a line manager only for a manager or a member", () => {
    expect(roleNeedsManager("manager")).toBe(true);
    expect(roleNeedsManager("member")).toBe(true);
    expect(roleNeedsManager("owner")).toBe(false);
    expect(roleNeedsManager("admin")).toBe(false);
    expect(roleNeedsManager("guest")).toBe(false);
  });

  it("tells an owner why delete is unavailable", () => {
    expect(deleteUnavailableReason({ viewerIsOwner: true, isSelf: true, lastOwner: false })).toBe("You cannot delete yourself.");
    expect(deleteUnavailableReason({ viewerIsOwner: true, isSelf: false, lastOwner: true })).toBe("The last owner cannot be removed.");
    expect(deleteUnavailableReason({ viewerIsOwner: true, isSelf: false, lastOwner: false })).toBeNull();
    expect(deleteUnavailableReason({ viewerIsOwner: false, isSelf: false, lastOwner: false })).toBeNull();
  });
});
