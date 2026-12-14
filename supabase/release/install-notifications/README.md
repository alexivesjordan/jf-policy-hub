# Install notification recipients

Stores the colleagues who receive install-booked and access-form notices. The table holds profile ids. Email addresses stay on `profiles`.

Access-form answers are still the existing jsonb. This migration does not rewrite them. A stored door height stays readable. New submissions stop asking for height.

## Pre-checks

`supabase/release/install-notifications/01-prechecks.sql`. Read only. Expect `recipients`, `people`, `setter`, and `audience` to be null.

## Rollback

`supabase/rollbacks/20261214180000_install_notify_recipients_down.sql`.

It drops the three functions and `ops.install_notify_recipients`. Test it on TEST inside a transaction, then roll that transaction back so the forward migration stays applied.

## Env

Server only. Do not change production env vars for this release.

- `EMAIL_ALLOWLIST` (new, optional). Comma-separated addresses. Outside production, Resend is called only when `EMAIL_REDIRECT_TO` is set and that address is on this list. Otherwise the send is logged and not delivered.
- `RESEND_API_KEY` and `EMAIL_REDIRECT_TO` are unchanged. Leave both blank in development to stay log-only.

## Destructive steps

None in the forward migration. The rollback drops the new table and the recipient rows in it. It does not delete installs, profiles, or access answers.
