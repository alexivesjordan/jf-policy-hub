-- Postgres cannot drop an enum value.
-- After 20261222101000_fabrications_pulse_down.sql, no rows should use fabricator.
-- The unused label stays on ops.resource_type. Do not apply this to production.

do $$
begin
  if exists (select 1 from ops.resources where resource_type::text = 'fabricator') then
    raise exception 'fabricator resources still exist';
  end if;
end
$$;
