-- Removes the People Pulse blackout dates added in 20261217110011.
-- Drops blackout rows created after that migration. Leave, sickness, and
-- existing bank holiday dates stay. The new bank-holiday kind column goes too.
-- No other tables are changed. Do not apply to production.

drop function if exists public.hr_team_grid(date, date);
drop function if exists public.hr_blackout_labels(date, date, text);
drop function if exists public.hr_can_manage_blackouts();

drop view if exists public.hr_blackout_dates;
drop table if exists hr.blackout_dates;
drop function if exists hr.can_manage_blackouts();
drop function if exists hr.stamp_blackout();

alter table hr.bank_holidays drop constraint if exists bank_holidays_kind_check;
alter table hr.bank_holidays drop column if exists kind;
