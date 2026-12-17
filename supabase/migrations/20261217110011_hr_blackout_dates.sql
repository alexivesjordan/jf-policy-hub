-- People Pulse blackout dates and the layered team calendar read.
-- Blackouts warn on holiday requests. They do not block a request or an approval.
-- New file only. Do not apply to production.

alter table hr.bank_holidays
  add column kind text not null default 'statutory';

alter table hr.bank_holidays
  add constraint bank_holidays_kind_check check (kind in ('statutory', 'company'));

create table hr.blackout_dates (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('company', 'department')),
  department text,
  start_date date not null,
  end_date date not null,
  label text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (char_length(label) between 1 and 80),
  check (
    (scope = 'company' and department is null)
    or (scope = 'department' and department is not null and char_length(department) between 1 and 120)
  )
);

comment on table hr.blackout_dates is
  'Company or department dates when holiday is discouraged. Shown on the team calendar and as a warning. Leave can still be requested and approved.';

create index hr_blackout_dates_span_idx on hr.blackout_dates (start_date, end_date);
create index hr_blackout_dates_department_idx on hr.blackout_dates (lower(department)) where scope = 'department';

create or replace function hr.stamp_blackout()
returns trigger
language plpgsql
set search_path = hr, public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  end if;
  new.label := trim(coalesce(new.label, ''));
  if new.scope = 'company' then
    new.department := null;
  else
    new.department := nullif(trim(coalesce(new.department, '')), '');
  end if;
  if new.scope = 'department' and new.department is null then
    raise exception 'app: Choose a department.';
  end if;
  if new.end_date < new.start_date then
    raise exception 'app: Check the dates.';
  end if;
  if char_length(new.label) < 1 or char_length(new.label) > 80 then
    raise exception 'app: Use a short label.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function hr.stamp_blackout() from public, anon, authenticated;

create trigger blackout_dates_stamp
before insert or update on hr.blackout_dates
for each row execute function hr.stamp_blackout();

create trigger blackout_dates_audit
after insert or update or delete on hr.blackout_dates
for each row execute function hr.audit_row_change();

create or replace function hr.can_manage_blackouts()
returns boolean
language sql
stable
security definer
set search_path = hr, public
as $$
  select public.is_active_user()
    and (
      hr.is_director()
      or public.workspace_is_admin()
    );
$$;

comment on function hr.can_manage_blackouts() is
  'Directors and the same workspace owners and admins who open People settings.';

revoke all on function hr.can_manage_blackouts() from public, anon;
grant execute on function hr.can_manage_blackouts() to authenticated, service_role;

create or replace function public.hr_can_manage_blackouts()
returns boolean
language sql
stable
security invoker
set search_path = hr, public
as $$
  select hr.can_manage_blackouts();
$$;

revoke all on function public.hr_can_manage_blackouts() from public, anon;
grant execute on function public.hr_can_manage_blackouts() to authenticated, service_role;

alter table hr.blackout_dates enable row level security;
revoke all on hr.blackout_dates from public, anon, authenticated;
grant select, insert, update, delete on hr.blackout_dates to authenticated;
grant all on hr.blackout_dates to service_role;

create policy blackout_dates_read on hr.blackout_dates
for select to authenticated
using ((select public.workspace_can('people', 'view')));

create policy blackout_dates_insert on hr.blackout_dates
for insert to authenticated
with check ((select hr.can_manage_blackouts()));

create policy blackout_dates_update on hr.blackout_dates
for update to authenticated
using ((select hr.can_manage_blackouts()))
with check ((select hr.can_manage_blackouts()));

create policy blackout_dates_delete on hr.blackout_dates
for delete to authenticated
using ((select hr.can_manage_blackouts()));

create or replace view public.hr_blackout_dates
with (security_barrier = true, security_invoker = true) as
select id, scope, department, start_date, end_date, label, created_by, created_at, updated_at
from hr.blackout_dates;

grant select, insert, update, delete on public.hr_blackout_dates to authenticated, service_role;

create or replace function public.hr_blackout_labels(p_start date, p_end date, p_department text)
returns jsonb
language sql
stable
security invoker
set search_path = hr, public
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id,
      'label', b.label,
      'scope', b.scope,
      'department', b.department,
      'startDate', b.start_date,
      'endDate', b.end_date
    ) order by b.start_date, b.label)
    from hr.blackout_dates b
    where p_start is not null
      and p_end is not null
      and p_end >= p_start
      and b.end_date >= p_start
      and b.start_date <= p_end
      and (
        b.scope = 'company'
        or (
          b.scope = 'department'
          and lower(b.department) = lower(nullif(trim(coalesce(p_department, '')), ''))
        )
      )
  ), '[]'::jsonb);
$$;

comment on function public.hr_blackout_labels(date, date, text) is
  'Company blackouts, plus department blackouts for the named department. A warning list, not a block.';

revoke all on function public.hr_blackout_labels(date, date, text) from public, anon;
grant execute on function public.hr_blackout_labels(date, date, text) to authenticated, service_role;

create or replace function public.hr_team_grid(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = hr, public
as $$
declare
  v_region text;
begin
  if not public.workspace_can('people', 'view') then
    raise exception 'app: You cannot see the calendar.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 62 then
    raise exception 'app: Check the dates.';
  end if;
  select bank_holiday_region into v_region from hr.settings limit 1;
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'name', coalesce(nullif(trim(e.preferred_name), ''), e.full_name),
        'department', coalesce(e.department, ''),
        'team', coalesce(p.title, ''),
        'location', coalesce(e.location, ''),
        'approvee', hr.manages(e.id)
      ) order by coalesce(nullif(trim(e.preferred_name), ''), e.full_name), e.id)
      from hr.employees e
      left join hr.positions p on p.id = e.position_id
      where e.status = 'active'
        and (e.end_date is null or e.end_date >= p_from)
    ), '[]'::jsonb),
    'spans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', span.id,
        'employeeId', span.employee_id,
        'layer', span.layer,
        'startsOn', span.starts_on,
        'endsOn', span.ends_on,
        'startHalf', span.start_half,
        'endHalf', span.end_half,
        'href', span.href
      ) order by span.starts_on, span.layer, span.id)
      from (
        select
          r.id,
          r.employee_id,
          case
            when r.status = 'requested' then 'leave_request'
            when r.status = 'approved' and r.kind = 'annual' then 'holiday'
            when r.status = 'approved' and r.kind in ('unpaid', 'other') then 'other_leave'
            else null
          end as layer,
          r.starts_on,
          r.ends_on,
          r.start_half,
          r.end_half,
          case
            when hr.is_self(r.employee_id) or (hr.aal_ok() and hr.can_view_employee(r.employee_id))
              then '/people/time-off?request=' || r.id::text
            else null
          end as href
        from hr.leave_requests r
        where r.status in ('requested', 'approved')
          and r.ends_on >= p_from
          and r.starts_on <= p_to
        union all
        select
          s.id,
          s.employee_id,
          case when s.status = 'closed' then 'sickness_closed' else 'sickness_open' end,
          s.starts_on,
          coalesce(s.ends_on, p_to),
          false,
          false,
          case
            when hr.is_self(s.employee_id) or (hr.aal_ok() and hr.can_view_employee(s.employee_id))
              then '/people/team/' || s.employee_id::text || '?tab=sickness'
            else null
          end
        from hr.sickness s
        where coalesce(s.ends_on, p_to) >= p_from
          and s.starts_on <= p_to
      ) span
      where span.layer is not null
    ), '[]'::jsonb),
    'bankHolidays', coalesce((
      select jsonb_agg(jsonb_build_object(
        'date', b.holiday_on,
        'title', b.title,
        'kind', b.kind
      ) order by b.holiday_on, b.kind, b.title)
      from hr.bank_holidays b
      where b.holiday_on between p_from and p_to
        and (b.kind = 'company' or b.region = coalesce(v_region, 'england-and-wales'))
    ), '[]'::jsonb),
    'blackouts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id,
        'scope', b.scope,
        'department', b.department,
        'startDate', b.start_date,
        'endDate', b.end_date,
        'label', b.label
      ) order by b.start_date, b.label)
      from hr.blackout_dates b
      where b.end_date >= p_from
        and b.start_date <= p_to
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.hr_team_grid(date, date) is
  'People, leave layers, bank holidays, and blackouts for the team calendar. Sickness reasons are never returned.';

revoke all on function public.hr_team_grid(date, date) from public, anon;
grant execute on function public.hr_team_grid(date, date) to authenticated, service_role;
