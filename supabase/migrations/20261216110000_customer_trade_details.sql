-- VAT and EORI Jordan Pulse remembers for a Cin7 customer.
-- Cin7 does not store these. An issued invoice keeps its own copy on the invoice.
-- New file only. Apply on TEST jqdhkrlopmgbwbjebgxy. Do not apply to production.

create table logistics.customer_trade_details (
  cin7_customer_id text primary key check (
    cin7_customer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ),
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 200),
  vat_number text check (vat_number is null or char_length(vat_number) between 1 and 80),
  eori_number text check (eori_number is null or char_length(eori_number) between 1 and 80),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on table logistics.customer_trade_details is
  'VAT and EORI for a Cin7 customer. Changing a row does not change an issued commercial invoice.';
comment on column logistics.customer_trade_details.cin7_customer_id is
  'Cin7 CustomerID, stored in lower case.';
comment on column logistics.customer_trade_details.customer_name is
  'Customer name from Cin7 at the last save. Not edited on the invoice.';

create index customer_trade_details_name_idx
  on logistics.customer_trade_details (customer_name);
create index customer_trade_details_updated_by_idx
  on logistics.customer_trade_details (updated_by);

create or replace function logistics.customer_trade_details_touch()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

comment on function logistics.customer_trade_details_touch() is
  'Stamps updated_by from the signed-in user and updated_at. Does not bypass row security.';

revoke all on function logistics.customer_trade_details_touch() from public, anon;
grant execute on function logistics.customer_trade_details_touch() to authenticated, service_role;

create trigger customer_trade_details_touch
before insert or update on logistics.customer_trade_details
for each row execute function logistics.customer_trade_details_touch();

alter table logistics.customer_trade_details enable row level security;

revoke all on logistics.customer_trade_details from public, anon;
grant select, insert, update on logistics.customer_trade_details to authenticated;
grant all on logistics.customer_trade_details to service_role;

create policy customer_trade_details_select
on logistics.customer_trade_details
for select
to authenticated
using ((select logistics.can_use()));

create policy customer_trade_details_insert
on logistics.customer_trade_details
for insert
to authenticated
with check ((select public.workspace_can('logistics', 'edit')));

create policy customer_trade_details_update
on logistics.customer_trade_details
for update
to authenticated
using ((select public.workspace_can('logistics', 'edit')))
with check ((select public.workspace_can('logistics', 'edit')));
