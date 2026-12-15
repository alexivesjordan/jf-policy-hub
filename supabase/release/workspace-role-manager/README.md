# Role and line manager

Migration `20261215170000_workspace_role_manager.sql`.

Each person's page has a Role: Owner, Admin, Manager, Member, or Guest. Manager is a role again. It does not open any pulse. Per-person grants from `20261215143000_pulse_person_grants` still decide View and Edit. Owners already have every pulse, and that stays.

When the role is Manager or Member, an owner can set a line manager. That is `profiles.manager_id`. `hr.employees.manager_id` stays the org-chart seat manager. Most people have no employee row, and that column is rewritten from the seat, so it is not reused.

Only an owner can change a role or a line manager. `workspace_set_role` is security definer with a pinned search path. A signed-in person cannot change those columns with a direct update. A person cannot be their own manager. The last active owner cannot be removed. Leaving Owner sets the legacy profile role back to staff, so pulse grants can be edited afterwards and the person is not left with full access.

Delete user stays on the person page for an owner, with a confirm step, and still calls `admin_delete_user`. You cannot delete yourself. The last owner cannot be deleted. Future bookings and calendar blocks are unchanged.

## Apply

1. Run `01-prechecks.sql`. It only reads.
2. Apply `supabase/migrations/20261215170000_workspace_role_manager.sql` on TEST `jqdhkrlopmgbwbjebgxy`.

Do not apply this to production `betcmpiriodyqvwgnoip`.

## Rollback

`supabase/rollbacks/20261215170000_workspace_role_manager_down.sql`.

Destructive parts:

- Anyone whose role is Manager becomes Member. Their pulse grants stay.
- Line manager values in `profiles.manager_id` are dropped.

Try the rollback inside a transaction on TEST before using it anywhere else.

## Checked on TEST

Pre-checks, before apply: one active owner, no manager role, no `profiles.manager_id`, `hr.employees.manager_id` already present, `admin_delete_user` executable by `authenticated` and not by `anon`.

`supabase/tests/workspace_role_manager.sql`: `RESULTS ok=12 fail=0`, then the script raised and the transaction rolled back. A second owner named Nik Elphik existed only inside that transaction. Alex Ives was still the active owner afterwards.

The rollback was run inside a transaction and aborted. Inside that transaction the manager column and `workspace_set_role` were gone and the role check was owner, admin, member, guest. After the abort, TEST still has the new migration.
