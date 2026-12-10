-- Read only. Run before 20261204190000_two_step_owner_reset.sql.
-- 20261204143000 must already be applied. Do not apply to production.

select
  to_regclass('core.two_step_reset_audit') as audit,
  to_regclass('core.two_step_reset_required') as required,
  to_regprocedure('public.two_step_owner_reset(uuid, text, boolean)') as reset,
  to_regclass('core.recovery_codes') as recovery_codes,
  to_regclass('core.two_step_setup') as setup,
  to_regprocedure('public.two_step_due()') as due,
  to_regprocedure('public.two_step_recovery_redeem(text)') as redeem;
