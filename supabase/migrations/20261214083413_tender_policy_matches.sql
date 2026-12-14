-- Sales users can see which Policy Hub policies match the bid library.
-- Titles only. The policy documents stay behind the existing Policy Hub rules.

create or replace function public.tender_policy_matches()
returns table (id uuid, title text, status text)
language sql
stable
security definer
set search_path = public
as $$
  select policy.id, policy.title, policy.status
  from public.policies policy
  where (select public.workspace_can('sales', 'view'))
    and policy.status <> 'archived'
    and (
      policy.title ~* 'health[[:space:]]*&[[:space:]]*safety|health and safety'
      or policy.title ~* 'data protection'
      or policy.title ~* 'complaint'
      or policy.title ~* 'business continuity'
      or policy.title ~* '(^|[^[:alnum:]])environment'
    );
$$;

revoke all on function public.tender_policy_matches() from public, anon;
grant execute on function public.tender_policy_matches() to authenticated, service_role;

comment on function public.tender_policy_matches() is
  'Policy titles that match bid-library groups. Sales view only. Does not copy policy text.';
