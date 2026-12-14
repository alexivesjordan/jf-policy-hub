-- Drops install notification recipients. Does not change access-form answers or installs.
-- Run on TEST inside a transaction first, then roll that transaction back.

drop function if exists public.install_notification_audience(uuid);
drop function if exists public.install_set_notify_recipients(uuid[]);
drop function if exists public.install_notify_people();
drop table if exists ops.install_notify_recipients;
