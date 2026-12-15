# Bolting-down waiver and install-quote questions

Migration `20261215190000_bolting_waiver.sql`.

Sales > Quotes > Create install quote:

- Parking distance is labelled in metres. The number was already metres in the long-carry price and the install-day hours. No proposal document prints this field. Depot mileage stays a separate miles figure.
- Other restrictions is no longer shown or collected. A saved quote that still has it loads. Re-saving keeps that text.
- "Is parking free?" is the question on screen. The stored `paid` value is unchanged: `yes` still means the customer pays, so an old quote shows "No".
- "Does kit need bolting down?" has no default and is required to save. Older quotes still open. The answer is on the quote and, once booked, on the install.

When the answer is Yes, booking the install emails a waiver to the quote contact. No customer email does not block the booking. The install shows "Not sent (no email)" and a Send waiver button once an email exists. Resend waiver issues a new link. Outside production, Pulse email still delivers only to an allowlisted `EMAIL_REDIRECT_TO` address.

The customer signs on `/waiver/[token]`. The token is 32 random bytes, stored as a hash, expires after 30 days, and can be signed once. The row keeps the name, time, IP, user agent, and the exact text and hash. A PDF of that record is stored in the private `bolting-waivers` bucket and opens from the install with a signed URL. Storage select is limited to people who can read that install. The waiver tables have RLS and no client policies. Signing goes through service-role functions that check the token.

The placeholder template is one row in `ops.bolting_waiver_template`, version 1. An admin edits it under Install quoting settings. Saving a change increments the version. A signature keeps the text that was signed.

## Apply

1. Run `prechecks.sql`. It only reads.
2. Apply `supabase/migrations/20261215190000_bolting_waiver.sql` on TEST `jqdhkrlopmgbwbjebgxy`.

## Rollback

`supabase/rollbacks/20261215190000_bolting_waiver_down.sql`.

It drops the waiver rows, the signed PDFs, and the bucket, and restores the previous access check. Quote rows stay. A quote saved without other restrictions cannot be re-saved until that field is present again. `kitBolted` keys already stored are left in place. Do not run it on production from this branch.

## TEST

Prechecks on `jqdhkrlopmgbwbjebgxy`: 10 install quotes, 9 installs, no waiver tables, no `bolting-waivers` bucket, 0 quotes with `otherMode`, 0 quotes with `kitBolted`, `access_answers_ready` and `install_save_quote` present.

After apply, rollback, and re-apply: the 10 quotes were still there. The bucket is private. Template version is 1. A quote without `kitBolted` is not ready. A quote with `kitBolted` and no other restrictions is ready. `install_bolting_waiver` refuses a field engineer.

`supabase/tests/bolting_waiver.sql` on TEST: `RESULTS ok=24 fail=0`. The script then raises, so the session rolls back. A missing email stays `not_sent`. A failed resend restores the previous link. Signing records the name, IP, user agent, and body hash. A second sign is refused. An expired link does not sign. Anon and a user without sales cannot read the file. A sales editor can. A bad storage path is refused.

`supabase/tests/quote_access_rls.sql`: `RESULTS ok=7 fail=0`. `supabase/tests/install_lift_dates.sql`: `RESULTS ok=5 fail=0`.

The security advisor warns that the staff functions are security definer and executable by `authenticated`, the same warning it already raises for the other install RPCs. Each one checks a sales or operations grant. `bolting_waiver_preview` and `bolting_waiver_sign` are service role only. The two waiver tables have RLS and no policies, so the Data API cannot read them. That is intentional.

## Verdict

READY for review. Not applied to production.

Destructive steps:

- Rollback deletes waiver rows and the PDFs in `bolting-waivers`. A signature is not put back.
- A new save requires the bolting answer. Older quotes stay readable and can still be booked. Booking an older quote that has no answer does not send a waiver.
- Re-saving a quote keeps other restrictions that were already stored. The screen does not show them.
- The stored `paid` flag is not rewritten.
