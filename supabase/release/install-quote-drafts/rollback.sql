-- Restore insert-on-every-price install_save_quote from 20261113230000_engineer_review.sql.
-- Drops the draft expiry column, the purge function, and the booking segment save.
-- Does not delete install or quote rows. Dropping expires_at and updated_at discards those two columns.

create or replace function public.install_save_quote(p_order_number text, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_id uuid;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot save an install quote.';
  end if;
  if not (public.workspace_can('sales', 'edit') or public.workspace_can('operations', 'edit')) then
    raise exception 'app: You cannot save an install quote.';
  end if;
  if nullif(btrim(coalesce(p_order_number, '')), '') is null then
    raise exception 'app: Enter an order number.';
  end if;
  insert into ops.install_quotes (created_by, order_number, payload)
  values (auth.uid(), btrim(p_order_number), coalesce(p_payload, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.install_save_quote(text, jsonb) from public, anon;
grant execute on function public.install_save_quote(text, jsonb) to authenticated, service_role;

drop function if exists public.install_remember_booked_segment(uuid);
drop function if exists public.install_purge_expired_quotes();
drop index if exists ops.install_quotes_open_draft_idx;

alter table ops.install_quotes drop column if exists expires_at;
alter table ops.install_quotes drop column if exists updated_at;
