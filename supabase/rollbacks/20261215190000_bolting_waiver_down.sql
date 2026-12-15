-- Rolls back 20261215190000_bolting_waiver.sql.
-- Drops waiver rows, including any signature, and the private PDF bucket. Quote rows stay.
-- Storage blocks a plain delete. This transaction allows that delete, then removes the bucket.
select set_config('storage.allow_delete_query', 'true', true);
-- A quote saved without otherMode cannot be re-saved until that field is present again.
-- kitBolted keys already stored on a quote stay. This does not rewrite them.
-- Do not run this on production from this branch.

drop policy if exists "Install readers read bolting waivers" on storage.objects;
delete from storage.objects where bucket_id = 'bolting-waivers';
delete from storage.buckets where id = 'bolting-waivers';

drop function if exists public.bolting_waiver_store_document(text, text);
drop function if exists ops.can_read_install(uuid);
drop function if exists public.bolting_waiver_sign(text, text, boolean, text, text);
drop function if exists public.bolting_waiver_preview(text);
drop function if exists public.bolting_waiver_mark(uuid, boolean, text);
drop function if exists public.bolting_waiver_stage(uuid, text, text, text, integer, timestamptz);
drop function if exists public.bolting_waiver_prepare(uuid, boolean);
drop function if exists public.install_bolting_waiver(uuid);
drop function if exists public.bolting_waiver_template_save(text);
drop function if exists public.bolting_waiver_template_read();
drop function if exists ops.bolting_waiver_assert_staff(boolean);

drop table if exists ops.install_bolting_waivers;
drop table if exists ops.bolting_waiver_template;

create or replace function ops.access_answers_ready(p_access jsonb)
returns boolean
language sql
immutable
as $$
  select coalesce(
    jsonb_typeof(p_access) = 'object'
    and p_access->>'groundFloor' in ('yes', 'no')
    and p_access->>'parking' in ('yes', 'no')
    and p_access->>'accessPoint' in ('single_door', 'double_door', 'fire_exit')
    and p_access->>'otherMode' in ('none', 'text')
    and (
      p_access->>'groundFloor' = 'yes'
      or (
        coalesce(p_access->>'floorLevel', '') ~ '^[1-9][0-9]{0,2}$'
        and coalesce(p_access->>'steps', '') ~ '^[0-9]{1,3}$'
        and p_access->>'equipmentLift' in ('yes', 'no')
      )
    )
    and (
      p_access->>'parking' = 'no'
      or (
        char_length(btrim(coalesce(p_access->>'distance', ''))) between 1 and 120
        and p_access->>'paid' in ('yes', 'no')
      )
    )
    and (
      p_access->>'otherMode' = 'none'
      or char_length(btrim(coalesce(p_access->>'otherText', ''))) between 1 and 500
    ),
    false
  );
$$;

create or replace function public.install_save_quote(p_order_number text, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_id uuid;
  v_order text;
  v_key text;
  v_access jsonb;
  v_kind text;
  v_name text;
  v_value numeric;
  v_price numeric;
  v_weight numeric;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot save an install quote.';
  end if;
  if not (public.workspace_can('sales', 'edit') or public.workspace_can('operations', 'edit')) then
    raise exception 'app: You cannot save an install quote.';
  end if;
  v_order := btrim(coalesce(p_order_number, ''));
  v_key := ops.install_order_key(v_order);
  if v_key is null then
    raise exception 'app: Enter an order number.';
  end if;
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  v_access := p_payload->'accessAnswers';
  if not ops.access_answers_ready(v_access) then
    raise exception 'app: Answer the access questions before quoting.';
  end if;
  v_kind := case
    when p_payload->>'quoteKind' in ('install', 'ppm', 'combined') then p_payload->>'quoteKind'
    when nullif(btrim(coalesce(p_payload->>'serviceQuoteId', '')), '') is not null then 'combined'
    else 'install'
  end;
  v_name := nullif(btrim(coalesce(p_payload->>'customerName', '')), '');
  v_value := ops.quote_numeric(p_payload->>'goodsNet');
  v_price := ops.quote_numeric(p_payload->>'installPrice');
  v_weight := ops.quote_order_weight(p_payload);

  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || v_key, 0));

  select q.id into v_id
  from ops.install_quotes q
  where q.created_by = auth.uid()
    and q.install_id is null
    and ops.install_order_key(q.order_number) = v_key
    and not exists (select 1 from ops.installs i where i.quote_id = q.id)
  order by q.updated_at desc, q.created_at desc
  limit 1
  for update;

  if v_id is not null then
    update ops.install_quotes
    set order_number = v_order,
        payload = coalesce(p_payload, '{}'::jsonb),
        access_answers = v_access,
        customer_name = v_name,
        order_value = v_value,
        install_price = v_price,
        order_weight = v_weight,
        quote_kind = v_kind,
        expires_at = now() + interval '7 days',
        updated_at = now()
    where id = v_id;
    return v_id;
  end if;

  insert into ops.install_quotes (
    created_by, order_number, payload, access_answers,
    customer_name, order_value, install_price, order_weight, quote_kind,
    expires_at, updated_at
  )
  values (
    auth.uid(), v_order, coalesce(p_payload, '{}'::jsonb), v_access,
    v_name, v_value, v_price, v_weight, v_kind,
    now() + interval '7 days', now()
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.install_save_quote(text, jsonb) from public, anon;
grant execute on function public.install_save_quote(text, jsonb) to authenticated, service_role;
