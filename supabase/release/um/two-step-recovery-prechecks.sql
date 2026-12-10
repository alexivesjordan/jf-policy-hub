-- Read only. Run before 20261204143000_two_step_recovery.sql.
-- 20261127140000 and 20261127160000 must already be applied.
-- Do not apply to production.

select
  to_regclass('core.recovery_codes') as recovery_codes,
  to_regclass('core.two_step_setup') as setup,
  to_regprocedure('public.two_step_due()') as due,
  to_regprocedure('public.trust_device(text)') as trust_device,
  to_regprocedure('core.code_hash(text)') as code_hash;
