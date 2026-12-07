-- Private recent quotes for the signed-in rep. One row per order, newest first.
-- Drafts and booked quotes from the last 7 days. Not an operational list.
-- Rollback: supabase/release/install-recent-quotes/rollback.sql

create or replace function public.install_recent_quotes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot see install quotes.';
  end if;
  if not (
    public.workspace_can('sales', 'view')
    or public.workspace_can('operations', 'view')
  ) then
    raise exception 'app: You cannot see install quotes.';
  end if;
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;

  return coalesce((
    select jsonb_agg(item order by item->>'updatedAt' desc)
    from (
      select distinct on (ops.install_order_key(q.order_number))
        jsonb_build_object(
          'id', q.id,
          'orderNumber', q.order_number,
          'customerName', coalesce(q.payload->>'customerName', ''),
          'installPrice', nullif(q.payload->>'installPrice', '')::numeric,
          'booked', exists (
            select 1 from ops.installs i
            where i.quote_id = q.id
              and i.status not in ('cancelled', 'quoting')
          ),
          'updatedAt', greatest(
            q.updated_at,
            coalesce((
              select max(i.created_at)
              from ops.installs i
              where i.quote_id = q.id
                and i.status <> 'cancelled'
            ), q.updated_at)
          )
        ) as item
      from ops.install_quotes q
      where (q.created_by = auth.uid() or q.owner_user_id = auth.uid())
        and (
          (
            q.install_id is null
            and q.updated_at >= now() - interval '7 days'
            and (q.expires_at is null or q.expires_at > now())
            and not exists (select 1 from ops.installs i where i.quote_id = q.id)
          )
          or exists (
            select 1 from ops.installs i
            where i.quote_id = q.id
              and i.status <> 'cancelled'
              and greatest(i.created_at, q.updated_at) >= now() - interval '7 days'
          )
        )
      order by ops.install_order_key(q.order_number), q.updated_at desc
    ) picked
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.install_recent_quotes() from public, anon;
grant execute on function public.install_recent_quotes() to authenticated, service_role;
