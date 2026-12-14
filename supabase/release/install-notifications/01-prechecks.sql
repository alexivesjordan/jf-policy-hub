-- Read only. Expect every object to be null before the migration.

select
  to_regclass('ops.install_notify_recipients') as recipients,
  to_regprocedure('public.install_notify_people()') as people,
  to_regprocedure('public.install_set_notify_recipients(uuid[])') as setter,
  to_regprocedure('public.install_notification_audience(uuid)') as audience;
