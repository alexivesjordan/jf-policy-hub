-- One private install-quote draft per rep per order.
-- Pricing replaces that draft and sets a 7-day expiry. It does not create an install.
-- Existing rows keep a null expires_at, so the purge function cannot delete them.
-- This migration does not call the purge. Run it only after deletion is approved.
-- Rollback: supabase/release/install-quote-drafts/rollback.sql

alter table ops.install_quotes
  add column if not exists expires_at timestamptz,
  add column if not exists updated_at timestamptz;

update ops.install_quotes
set updated_at = created_at
where updated_at is null;

alter table ops.install_quotes
  alter column updated_at set default now();

alter table ops.install_quotes
  alter column updated_at set not null;

comment on column ops.install_quotes.expires_at is
  'When this private draft stops being the rep''s current price. Null on rows written before drafts, so purge leaves them.';

comment on column ops.install_quotes.updated_at is
  'Last time this quote was priced. Historical rows keep created_at.';

create index if not exists install_quotes_open_draft_idx
  on ops.install_quotes (created_by, (ops.install_order_key(order_number)))
  where install_id is null;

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
        expires_at = now() + interval '7 days',
        updated_at = now()
    where id = v_id;
    return v_id;
  end if;

  insert into ops.install_quotes (created_by, order_number, payload, expires_at, updated_at)
  values (auth.uid(), v_order, coalesce(p_payload, '{}'::jsonb), now() + interval '7 days', now())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.install_save_quote(text, jsonb) from public, anon;
grant execute on function public.install_save_quote(text, jsonb) to authenticated, service_role;

-- Saves the customer segment from a quote that already has an install.
-- Pricing does not call this. A draft with no install is refused.
create or replace function public.install_remember_booked_segment(p_quote uuid)
returns void
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_quote ops.install_quotes%rowtype;
  v_segment text;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot book an install.';
  end if;
  if not (public.workspace_can('sales', 'edit') or public.workspace_can('operations', 'edit')) then
    raise exception 'app: You cannot book an install.';
  end if;
  select * into v_quote from ops.install_quotes where id = p_quote;
  if v_quote.id is null then
    raise exception 'app: Price the order before booking.';
  end if;
  if v_quote.created_by is distinct from auth.uid()
     and not public.workspace_is_admin()
     and not public.workspace_can('operations', 'edit') then
    raise exception 'app: You cannot book that quote.';
  end if;
  if v_quote.install_id is null and not exists (
    select 1 from ops.installs i
    where i.quote_id = v_quote.id
      and i.status <> 'cancelled'
  ) then
    raise exception 'app: Book the install before saving the segment.';
  end if;
  v_segment := nullif(btrim(coalesce(v_quote.payload->>'segment', '')), '');
  if v_segment is null then
    return;
  end if;
  perform public.orbit_remember_segment(
    coalesce(v_quote.payload->>'cin7CustomerId', ''),
    coalesce(v_quote.payload->>'customerName', ''),
    v_segment
  );
end;
$$;

revoke all on function public.install_remember_booked_segment(uuid) from public, anon;
grant execute on function public.install_remember_booked_segment(uuid) to authenticated, service_role;

-- Explicit purge. Not scheduled, and not run by this migration.
-- Deletes only expired quote-only rows. Never a quote ops.installs.quote_id
-- still points at (that foreign key is ON DELETE RESTRICT), and never a quote
-- whose id is stored on a service quote.
create or replace function public.install_purge_expired_quotes()
returns integer
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_count integer := 0;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' and not public.workspace_is_admin() then
    raise exception 'app: You cannot purge quotes.';
  end if;
  delete from ops.install_quotes q
  where q.expires_at is not null
    and q.expires_at < now()
    and q.install_id is null
    and not exists (
      select 1 from ops.installs i where i.quote_id = q.id
    )
    and not exists (
      select 1 from ops.service_quotes s
      where position(q.id::text in coalesce(s.audit::text, '')) > 0
         or position(q.id::text in coalesce(s.prices::text, '')) > 0
    );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.install_purge_expired_quotes() is
  'Deletes expired quote-only drafts. Not scheduled. Do not run until deletion of existing quote-only rows is approved. Null expires_at is kept. Install and service-quote links are kept.';

revoke all on function public.install_purge_expired_quotes() from public, anon, authenticated;
grant execute on function public.install_purge_expired_quotes() to service_role;
