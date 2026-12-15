-- Read-only. Run on TEST jqdhkrlopmgbwbjebgxy before 20261215190000_bolting_waiver.sql.
-- Do not run on production.

select current_database() as db,
  (select count(*) from ops.install_quotes) as install_quotes,
  (select count(*) from ops.installs) as installs,
  to_regclass('ops.bolting_waiver_template') is null as waiver_template_absent,
  to_regclass('ops.install_bolting_waivers') is null as waiver_rows_absent,
  not exists (select 1 from storage.buckets where id = 'bolting-waivers') as bucket_absent,
  to_regprocedure('ops.access_answers_ready(jsonb)') is not null as access_ready,
  to_regprocedure('public.install_save_quote(text,jsonb)') is not null as save_quote,
  (select count(*) from ops.install_quotes where access_answers ? 'otherMode') as quotes_with_other_mode,
  (select count(*) from ops.install_quotes where access_answers ? 'kitBolted') as quotes_with_kit_bolted;
