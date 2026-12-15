# Pulse person grants

Migration `20261215143000_pulse_person_grants.sql`.

Each person has a direct grant on every pulse: No access, View, or Edit. Workspace owners and admins still have every pulse and are the only people who manage users. Teams and the old role list no longer open a pulse.

Team member type is separate from access. Primary field engineers are the default crew. A one-person job takes the first free primary (Lewis Beale, then Christian Brown). A larger job takes that many free primaries in the same order. Secondary field engineers (Peter Stirling, Ben Coe) are not auto-assigned. Setting a field-engineer type creates and links an installer resource when that person does not already have one.

Existing effective access is copied into `pulse_grants` before the resolver changes. Owners stay owners. Someone who could already open Sales because they had Operations keeps Sales as view, not a new edit.

## Apply

1. Run `01-prechecks.sql`. It only reads.
2. Apply `supabase/migrations/20261215143000_pulse_person_grants.sql` on TEST `jqdhkrlopmgbwbjebgxy`.

Do not apply this to production `betcmpiriodyqvwgnoip`.

## Rollback

`supabase/rollbacks/20261215143000_pulse_person_grants_down.sql` restores the previous access functions and drops the grant table.

Destructive parts:

- Installer resources this migration created are deleted when they have no booking. A resource that was booked after the migration is left in place. That link is not reversed.
- Grants edited after the migration are discarded. Access goes back to team and role rules.
- People who were Not a field engineer and were later saved as Not a field engineer lose the login link on their engineer resource. The resource row stays.

Try the rollback inside a transaction on TEST before using it anywhere else.
