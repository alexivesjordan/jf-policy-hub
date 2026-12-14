-- Ops install notification recipients. Profile ids only. Addresses stay on profiles.
-- Seed looks up Alex Ives and Simon Darlow by name. Ambiguous names are skipped.

create table ops.install_notify_recipients (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table ops.install_notify_recipients is
  'Workspace colleagues who receive install booked and access-form notices. Stores profile ids, not email addresses.';

alter table ops.install_notify_recipients enable row level security;

revoke all on table ops.install_notify_recipients from public, anon, authenticated;
grant select, insert, delete on table ops.install_notify_recipients to service_role;

create policy install_notify_recipients_admin
on ops.install_notify_recipients
for all
to authenticated
using (public.workspace_is_admin())
with check (public.workspace_is_admin());

insert into ops.install_notify_recipients (profile_id)
select p.id
from public.profiles p
where lower(btrim(p.full_name)) in ('alex ives', 'simon darlow')
  and p.is_active
  and (
    select count(*)
    from public.profiles same
    where lower(btrim(same.full_name)) = lower(btrim(p.full_name))
  ) = 1
on conflict (profile_id) do nothing;

create or replace function public.install_notify_people()
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot edit install notifications.';
  end if;
  if not public.workspace_is_admin() then
    raise exception 'app: You cannot edit install notifications.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', people.id,
      'name', people.full_name,
      'selected', people.selected
    ) order by people.full_name)
    from (
      select p.id, p.full_name,
        exists (
          select 1 from ops.install_notify_recipients r where r.profile_id = p.id
        ) as selected
      from public.profiles p
      where p.is_active
        and p.access_granted
        and nullif(btrim(p.full_name), '') is not null
      order by p.full_name
    ) people
  ), '[]'::jsonb);
end;
$$;

create or replace function public.install_set_notify_recipients(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ops, public
as $$
declare
  v_requested uuid[];
  v_ids uuid[];
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot edit install notifications.';
  end if;
  if not public.workspace_is_admin() then
    raise exception 'app: You cannot edit install notifications.';
  end if;
  select coalesce(array_agg(distinct requested.id), '{}')
  into v_requested
  from unnest(coalesce(p_ids, '{}'::uuid[])) as requested(id)
  where requested.id is not null;

  select coalesce(array_agg(p.id), '{}')
  into v_ids
  from public.profiles p
  where p.id = any (v_requested)
    and p.is_active
    and p.access_granted;

  if coalesce(array_length(v_requested, 1), 0) is distinct from coalesce(array_length(v_ids, 1), 0) then
    raise exception 'app: Choose active colleagues.';
  end if;
  if coalesce(array_length(v_ids, 1), 0) > 20 then
    raise exception 'app: Choose up to 20 people.';
  end if;

  delete from ops.install_notify_recipients;
  insert into ops.install_notify_recipients (profile_id)
  select id from unnest(v_ids) as id;
end;
$$;

create or replace function public.install_notification_audience(p_install uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ops, public
as $$
declare
  v_row ops.installs%rowtype;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'app: You cannot read install notification recipients.';
  end if;
  select * into v_row from ops.installs where id = p_install;
  if v_row.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'customerName', v_row.customer_name,
    'siteAddress', v_row.site_address,
    'startOn', v_row.start_on,
    'endOn', v_row.end_on,
    'sales', (
      select jsonb_build_object('id', p.id, 'name', p.full_name, 'email', p.email)
      from public.profiles p
      where p.id = v_row.booking_rep_id
    ),
    'ops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.full_name,
        'email', p.email
      ) order by p.full_name)
      from ops.install_notify_recipients r
      join public.profiles p on p.id = r.profile_id
      where p.is_active
        and nullif(btrim(p.email), '') is not null
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.install_notify_people() from public, anon;
revoke all on function public.install_set_notify_recipients(uuid[]) from public, anon;
revoke all on function public.install_notification_audience(uuid) from public, anon, authenticated;

grant execute on function public.install_notify_people() to authenticated, service_role;
grant execute on function public.install_set_notify_recipients(uuid[]) to authenticated, service_role;
grant execute on function public.install_notification_audience(uuid) to service_role;
