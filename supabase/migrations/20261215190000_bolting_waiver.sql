-- Bolting-down waiver, and the install-quote access questions Alex asked for.
-- Distance stays a metres figure. `paid` stays "the customer pays for parking".
-- Other restrictions are no longer required. A re-save keeps them when the form omits them.
-- kitBolted is required on a new save. Older rows are not rewritten.
-- Rollback: supabase/rollbacks/20261215190000_bolting_waiver_down.sql
-- The rollback drops waiver rows, including signatures. Quote rows stay.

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
    and p_access->>'kitBolted' in ('yes', 'no')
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
      nullif(btrim(coalesce(p_access->>'otherMode', '')), '') is null
      or p_access->>'otherMode' = 'none'
      or (
        p_access->>'otherMode' = 'text'
        and char_length(btrim(coalesce(p_access->>'otherText', ''))) between 1 and 500
      )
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
  v_previous jsonb;
  v_payload jsonb;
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
  v_payload := coalesce(p_payload, '{}'::jsonb);
  v_access := v_payload->'accessAnswers';

  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || v_key, 0));

  select q.id, q.access_answers into v_id, v_previous
  from ops.install_quotes q
  where q.created_by = auth.uid()
    and q.install_id is null
    and ops.install_order_key(q.order_number) = v_key
    and not exists (select 1 from ops.installs i where i.quote_id = q.id)
  order by q.updated_at desc, q.created_at desc
  limit 1
  for update;

  if v_id is not null
     and nullif(btrim(coalesce(v_access->>'otherMode', '')), '') is null
     and nullif(btrim(coalesce(v_previous->>'otherMode', '')), '') is not null
  then
    v_access := coalesce(v_access, '{}'::jsonb) || jsonb_build_object(
      'otherMode', v_previous->>'otherMode',
      'otherText', coalesce(v_previous->>'otherText', '')
    );
    v_payload := jsonb_set(v_payload, '{accessAnswers}', v_access, true);
  end if;

  if not ops.access_answers_ready(v_access) then
    raise exception 'app: Answer the access questions before quoting.';
  end if;

  v_kind := case
    when v_payload->>'quoteKind' in ('install', 'ppm', 'combined') then v_payload->>'quoteKind'
    when nullif(btrim(coalesce(v_payload->>'serviceQuoteId', '')), '') is not null then 'combined'
    else 'install'
  end;
  v_name := nullif(btrim(coalesce(v_payload->>'customerName', '')), '');
  v_value := ops.quote_numeric(v_payload->>'goodsNet');
  v_price := ops.quote_numeric(v_payload->>'installPrice');
  v_weight := ops.quote_order_weight(v_payload);

  if v_id is not null then
    update ops.install_quotes
    set order_number = v_order,
        payload = v_payload,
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
    auth.uid(), v_order, v_payload, v_access,
    v_name, v_value, v_price, v_weight, v_kind,
    now() + interval '7 days', now()
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.install_save_quote(text, jsonb) from public, anon;
grant execute on function public.install_save_quote(text, jsonb) to authenticated, service_role;

create table ops.bolting_waiver_template (
  id smallint primary key default 1,
  version integer not null default 1,
  body text not null,
  updated_at timestamptz not null default now(),
  constraint bolting_waiver_template_singleton check (id = 1),
  constraint bolting_waiver_template_version_check check (version >= 1),
  constraint bolting_waiver_template_body_check check (char_length(body) between 1 and 20000)
);

comment on table ops.bolting_waiver_template is
  'One waiver template. Alex replaces the body here. Version increments when the text changes.';

insert into ops.bolting_waiver_template (id, version, body)
values (
  1,
  1,
  $waiver$[PLACEHOLDER] Bolting-down waiver. The final Jordan Fitness waiver text will replace this.

Customer: {{customerName}}
Site: {{siteAddress}}
Order: {{orderNumber}}
Date: {{date}}$waiver$
);

create table ops.install_bolting_waivers (
  install_id uuid primary key references ops.installs (id) on delete cascade,
  kit_bolted boolean,
  status text not null,
  template_version integer,
  body_text text,
  body_sha256 text,
  token_hash text,
  prior_token_hash text,
  token_expires_at timestamptz,
  sent_to text,
  sent_at timestamptz,
  signed_at timestamptz,
  signer_name text,
  signer_ip text,
  signer_user_agent text,
  document_bucket text,
  document_path text,
  detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint install_bolting_waivers_status_check check (status in ('not_required', 'not_sent', 'sent', 'signed')),
  constraint install_bolting_waivers_token_hash_key unique (token_hash),
  constraint install_bolting_waivers_token_shape check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  constraint install_bolting_waivers_prior_shape check (prior_token_hash is null or prior_token_hash ~ '^[0-9a-f]{64}$'),
  constraint install_bolting_waivers_hash_shape check (body_sha256 is null or body_sha256 ~ '^[0-9a-f]{64}$'),
  constraint install_bolting_waivers_signed_check check (
    status <> 'signed'
    or (signed_at is not null and signer_name is not null and body_text is not null and body_sha256 is not null)
  ),
  constraint install_bolting_waivers_document_check check (
    document_path is null
    or document_path ~ '^[0-9a-fA-F-]{36}/signed\.pdf$'
  )
);

comment on table ops.install_bolting_waivers is
  'One bolting waiver per install. The token is stored as a hash. Signing goes through bolting_waiver_sign.';

alter table ops.bolting_waiver_template enable row level security;
alter table ops.install_bolting_waivers enable row level security;

revoke all on ops.bolting_waiver_template, ops.install_bolting_waivers from public, anon, authenticated;
grant all on ops.bolting_waiver_template, ops.install_bolting_waivers to service_role;

create or replace function ops.bolting_waiver_assert_staff(p_edit boolean)
returns void
language plpgsql
stable
set search_path = pg_catalog, ops, public
as $$
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  if ops.is_field_engineer() then
    raise exception 'app: You cannot change that install.';
  end if;
  if p_edit then
    if not (public.workspace_can('sales', 'edit') or public.workspace_can('operations', 'edit')) then
      raise exception 'app: You cannot change that install.';
    end if;
  elsif not (
    public.workspace_can('sales', 'view')
    or public.workspace_can('operations', 'view')
    or public.workspace_is_admin()
  ) then
    raise exception 'app: You cannot see that install.';
  end if;
end;
$$;

revoke all on function ops.bolting_waiver_assert_staff(boolean) from public, anon, authenticated;

create or replace function public.bolting_waiver_template_read()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_row ops.bolting_waiver_template%rowtype;
begin
  perform ops.bolting_waiver_assert_staff(false);
  select * into v_row from ops.bolting_waiver_template where id = 1;
  if v_row.id is null then
    raise exception 'app: Waiver template is not available.';
  end if;
  return jsonb_build_object('version', v_row.version, 'body', v_row.body);
end;
$$;

revoke all on function public.bolting_waiver_template_read() from public, anon;
grant execute on function public.bolting_waiver_template_read() to authenticated, service_role;

create or replace function public.bolting_waiver_template_save(p_body text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_row ops.bolting_waiver_template%rowtype;
begin
  if auth.uid() is null then
    raise exception 'app: You need to be signed in.';
  end if;
  if not public.workspace_is_admin() then
    raise exception 'app: You cannot edit that waiver.';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 20000 then
    raise exception 'app: Enter the waiver text.';
  end if;
  select * into v_row from ops.bolting_waiver_template where id = 1 for update;
  if v_row.id is null then
    raise exception 'app: Waiver template is not available.';
  end if;
  if v_row.body is not distinct from v_body then
    return jsonb_build_object('version', v_row.version, 'body', v_row.body);
  end if;
  update ops.bolting_waiver_template
  set body = v_body,
      version = version + 1,
      updated_at = now()
  where id = 1
  returning * into v_row;
  return jsonb_build_object('version', v_row.version, 'body', v_row.body);
end;
$$;

revoke all on function public.bolting_waiver_template_save(text) from public, anon;
grant execute on function public.bolting_waiver_template_save(text) to authenticated, service_role;

create or replace function public.install_bolting_waiver(p_install uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_row ops.install_bolting_waivers%rowtype;
  v_email text;
begin
  if ops.is_field_engineer() then
    raise exception 'app: You cannot see that install.';
  end if;
  perform ops.bolting_waiver_assert_staff(false);
  if not exists (select 1 from ops.installs where id = p_install) then
    raise exception 'app: That install was not found.';
  end if;
  select * into v_row from ops.install_bolting_waivers where install_id = p_install;
  select nullif(btrim(coalesce(contact_email, '')), '') into v_email from ops.installs where id = p_install;
  if v_row.install_id is null then
    return jsonb_build_object('status', null, 'kitBolted', null, 'contactEmail', v_email);
  end if;
  return jsonb_build_object(
    'status', v_row.status,
    'kitBolted', v_row.kit_bolted,
    'signedAt', v_row.signed_at,
    'signerName', v_row.signer_name,
    'sentAt', v_row.sent_at,
    'sentTo', v_row.sent_to,
    'detail', v_row.detail,
    'contactEmail', v_email,
    'version', v_row.template_version,
    'documentPath', v_row.document_path
  );
end;
$$;

revoke all on function public.install_bolting_waiver(uuid) from public, anon;
grant execute on function public.install_bolting_waiver(uuid) to authenticated, service_role;

create or replace function public.bolting_waiver_prepare(p_install uuid, p_resend boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_install ops.installs%rowtype;
  v_access jsonb;
  v_kit text;
  v_row ops.install_bolting_waivers%rowtype;
  v_template ops.bolting_waiver_template%rowtype;
  v_email text;
begin
  perform ops.bolting_waiver_assert_staff(true);
  select * into v_install from ops.installs where id = p_install;
  if v_install.id is null then
    raise exception 'app: That install was not found.';
  end if;
  if v_install.status = 'cancelled' then
    raise exception 'app: This install is cancelled.';
  end if;
  if v_install.status = 'completed' then
    raise exception 'app: This install is completed.';
  end if;
  select q.access_answers into v_access from ops.install_quotes q where q.id = v_install.quote_id;
  v_kit := v_access->>'kitBolted';
  select * into v_row from ops.install_bolting_waivers where install_id = p_install;
  if v_row.status = 'signed' then
    return jsonb_build_object('action', 'signed', 'kitBolted', true, 'status', 'signed');
  end if;
  if v_kit is null then
    return jsonb_build_object('action', 'skip');
  end if;
  if v_kit = 'no' then
    insert into ops.install_bolting_waivers (install_id, kit_bolted, status, detail, updated_at)
    values (p_install, false, 'not_required', null, now())
    on conflict (install_id) do update
      set kit_bolted = false,
          status = 'not_required',
          detail = null,
          token_hash = null,
          prior_token_hash = null,
          token_expires_at = null,
          body_text = null,
          body_sha256 = null,
          template_version = null,
          sent_to = null,
          sent_at = null,
          updated_at = now()
      where ops.install_bolting_waivers.status is distinct from 'signed';
    return jsonb_build_object('action', 'not_required', 'kitBolted', false, 'status', 'not_required');
  end if;
  if v_kit is distinct from 'yes' then
    return jsonb_build_object('action', 'skip');
  end if;

  v_email := nullif(btrim(coalesce(v_install.contact_email, '')), '');
  if v_row.status = 'sent' and coalesce(p_resend, false) = false then
    return jsonb_build_object('action', 'sent', 'kitBolted', true, 'status', 'sent', 'email', v_row.sent_to);
  end if;
  if v_email is null or position('@' in v_email) = 0 then
    insert into ops.install_bolting_waivers (install_id, kit_bolted, status, detail, updated_at)
    values (p_install, true, 'not_sent', 'No customer email', now())
    on conflict (install_id) do update
      set kit_bolted = true,
          status = 'not_sent',
          detail = 'No customer email',
          updated_at = now()
      where ops.install_bolting_waivers.status is distinct from 'signed';
    return jsonb_build_object(
      'action', 'not_sent',
      'kitBolted', true,
      'status', 'not_sent',
      'detail', 'No customer email'
    );
  end if;

  select * into v_template from ops.bolting_waiver_template where id = 1;
  if v_template.id is null then
    raise exception 'app: Waiver template is not available.';
  end if;
  insert into ops.install_bolting_waivers (install_id, kit_bolted, status, detail, updated_at)
  values (p_install, true, 'not_sent', null, now())
  on conflict (install_id) do update
    set kit_bolted = true,
        updated_at = now()
    where ops.install_bolting_waivers.status is distinct from 'signed';
  return jsonb_build_object(
    'action', 'send',
    'kitBolted', true,
    'email', v_email,
    'customerName', coalesce(v_install.customer_name, ''),
    'siteAddress', coalesce(v_install.site_address, ''),
    'orderNumber', coalesce(v_install.order_number, ''),
    'templateVersion', v_template.version,
    'templateBody', v_template.body
  );
end;
$$;

revoke all on function public.bolting_waiver_prepare(uuid, boolean) from public, anon;
grant execute on function public.bolting_waiver_prepare(uuid, boolean) to authenticated, service_role;

create or replace function public.bolting_waiver_stage(
  p_install uuid,
  p_token_hash text,
  p_body text,
  p_sha256 text,
  p_version integer,
  p_expires timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_install ops.installs%rowtype;
  v_row ops.install_bolting_waivers%rowtype;
  v_email text;
begin
  perform ops.bolting_waiver_assert_staff(true);
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'app: That waiver could not be prepared.';
  end if;
  if p_expires is null or p_expires <= now() then
    raise exception 'app: That waiver could not be prepared.';
  end if;
  if char_length(coalesce(p_body, '')) < 1 or char_length(p_body) > 20000 or p_version is null or p_version < 1 then
    raise exception 'app: That waiver could not be prepared.';
  end if;
  select * into v_install from ops.installs where id = p_install;
  if v_install.id is null then
    raise exception 'app: That install was not found.';
  end if;
  if v_install.status = 'cancelled' then
    raise exception 'app: This install is cancelled.';
  end if;
  if v_install.status = 'completed' then
    raise exception 'app: This install is completed.';
  end if;
  v_email := nullif(btrim(coalesce(v_install.contact_email, '')), '');
  if v_email is null or position('@' in v_email) = 0 then
    raise exception 'app: Add the customer email before sending the waiver.';
  end if;
  select * into v_row from ops.install_bolting_waivers where install_id = p_install for update;
  if v_row.status = 'signed' then
    raise exception 'app: This waiver is already signed.';
  end if;
  insert into ops.install_bolting_waivers (
    install_id, kit_bolted, status, template_version, body_text, body_sha256,
    token_hash, prior_token_hash, token_expires_at, sent_to, detail, updated_at
  )
  values (
    p_install, true, 'not_sent', p_version, p_body, p_sha256,
    p_token_hash,
    case when v_row.status = 'sent' then v_row.token_hash else null end,
    p_expires, v_email, null, now()
  )
  on conflict (install_id) do update
    set kit_bolted = true,
        template_version = excluded.template_version,
        body_text = excluded.body_text,
        body_sha256 = excluded.body_sha256,
        prior_token_hash = case
          when ops.install_bolting_waivers.status = 'sent' then ops.install_bolting_waivers.token_hash
          else null
        end,
        token_hash = excluded.token_hash,
        token_expires_at = excluded.token_expires_at,
        sent_to = excluded.sent_to,
        detail = null,
        updated_at = now()
    where ops.install_bolting_waivers.status is distinct from 'signed';
end;
$$;

revoke all on function public.bolting_waiver_stage(uuid, text, text, text, integer, timestamptz) from public, anon;
grant execute on function public.bolting_waiver_stage(uuid, text, text, text, integer, timestamptz) to authenticated, service_role;

create or replace function public.bolting_waiver_mark(p_install uuid, p_sent boolean, p_detail text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_row ops.install_bolting_waivers%rowtype;
begin
  perform ops.bolting_waiver_assert_staff(true);
  select * into v_row from ops.install_bolting_waivers where install_id = p_install for update;
  if v_row.install_id is null or v_row.status = 'signed' then
    return;
  end if;
  if coalesce(p_sent, false) then
    update ops.install_bolting_waivers
    set status = 'sent',
        sent_at = now(),
        prior_token_hash = null,
        detail = null,
        updated_at = now()
    where install_id = p_install;
    return;
  end if;
  if v_row.prior_token_hash is not null then
    update ops.install_bolting_waivers
    set token_hash = prior_token_hash,
        prior_token_hash = null,
        status = 'sent',
        detail = nullif(btrim(coalesce(p_detail, '')), ''),
        updated_at = now()
    where install_id = p_install;
    return;
  end if;
  update ops.install_bolting_waivers
  set status = 'not_sent',
      token_hash = null,
      token_expires_at = null,
      detail = nullif(btrim(coalesce(p_detail, '')), ''),
      updated_at = now()
  where install_id = p_install;
end;
$$;

revoke all on function public.bolting_waiver_mark(uuid, boolean, text) from public, anon;
grant execute on function public.bolting_waiver_mark(uuid, boolean, text) to authenticated, service_role;

create or replace function public.bolting_waiver_preview(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_row ops.install_bolting_waivers%rowtype;
begin
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'invalid');
  end if;
  select * into v_row from ops.install_bolting_waivers where token_hash = p_token_hash;
  if v_row.install_id is null or v_row.body_text is null then
    return jsonb_build_object('state', 'invalid');
  end if;
  if v_row.status = 'signed' then
    return jsonb_build_object(
      'state', 'signed',
      'body', v_row.body_text,
      'version', v_row.template_version,
      'signerName', v_row.signer_name,
      'signedAt', v_row.signed_at
    );
  end if;
  if v_row.token_expires_at is null or v_row.token_expires_at <= now() then
    return jsonb_build_object('state', 'invalid');
  end if;
  return jsonb_build_object(
    'state', 'open',
    'body', v_row.body_text,
    'version', v_row.template_version
  );
end;
$$;

revoke all on function public.bolting_waiver_preview(text) from public, anon, authenticated;
grant execute on function public.bolting_waiver_preview(text) to service_role;

create or replace function public.bolting_waiver_sign(
  p_token_hash text,
  p_name text,
  p_agreed boolean,
  p_ip text,
  p_user_agent text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_row ops.install_bolting_waivers%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_signed timestamptz := now();
  v_install ops.installs%rowtype;
  v_ip text;
begin
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'app: That link is not valid.';
  end if;
  select * into v_row from ops.install_bolting_waivers where token_hash = p_token_hash for update;
  if v_row.install_id is null or v_row.body_text is null then
    raise exception 'app: That link is not valid.';
  end if;
  if v_row.status = 'signed' then
    raise exception 'app: This waiver is already signed.';
  end if;
  if v_row.token_expires_at is null or v_row.token_expires_at <= now() then
    raise exception 'app: This link has expired.';
  end if;
  if p_agreed is not true then
    raise exception 'app: Agree to the waiver before signing.';
  end if;
  if v_name !~ '\S\s+\S' or char_length(v_name) > 200 then
    raise exception 'app: Enter your full name.';
  end if;
  v_ip := nullif(left(btrim(coalesce(p_ip, '')), 80), '');
  select * into v_install from ops.installs where id = v_row.install_id;
  update ops.install_bolting_waivers
  set status = 'signed',
      signed_at = v_signed,
      signer_name = v_name,
      signer_ip = v_ip,
      signer_user_agent = nullif(left(btrim(coalesce(p_user_agent, '')), 500), ''),
      prior_token_hash = null,
      detail = null,
      updated_at = v_signed
  where install_id = v_row.install_id;
  return jsonb_build_object(
    'ok', true,
    'signerName', v_name,
    'signedAt', v_signed,
    'installId', v_row.install_id,
    'orderNumber', coalesce(v_install.order_number, ''),
    'body', v_row.body_text,
    'version', v_row.template_version,
    'ip', coalesce(v_ip, '')
  );
end;
$$;

revoke all on function public.bolting_waiver_sign(text, text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.bolting_waiver_sign(text, text, boolean, text, text) to service_role;

create or replace function ops.can_read_install(p_install uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, ops, public
as $$
  select coalesce(
    auth.uid() is not null
    and p_install is not null
    and exists (select 1 from ops.installs i where i.id = p_install)
    and (
      public.workspace_can('operations', 'view')
      or public.workspace_can('sales', 'view')
      or public.workspace_is_admin()
      or exists (
        select 1 from ops.installs i
        where i.id = p_install and i.booking_rep_id = auth.uid()
      )
      or exists (
        select 1
        from ops.install_work_tasks t
        join ops.install_work_assignees a on a.task_id = t.id
        where t.install_id = p_install and a.profile_id = auth.uid()
      )
    ),
    false
  );
$$;

revoke all on function ops.can_read_install(uuid) from public, anon;
grant execute on function ops.can_read_install(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bolting-waivers', 'bolting-waivers', false, 5242880, array['application/pdf']::text[])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Install readers read bolting waivers"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'bolting-waivers'
  and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
  and ops.can_read_install(((storage.foldername(name))[1])::uuid)
);

create or replace function public.bolting_waiver_store_document(p_token_hash text, p_path text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, ops, public
as $$
declare
  v_row ops.install_bolting_waivers%rowtype;
  v_path text := btrim(coalesce(p_path, ''));
begin
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'app: That waiver file could not be stored.';
  end if;
  select * into v_row from ops.install_bolting_waivers where token_hash = p_token_hash for update;
  if v_row.install_id is null or v_row.status <> 'signed' then
    raise exception 'app: That waiver file could not be stored.';
  end if;
  if v_path is distinct from v_row.install_id::text || '/signed.pdf' then
    raise exception 'app: That waiver file could not be stored.';
  end if;
  update ops.install_bolting_waivers
  set document_bucket = 'bolting-waivers',
      document_path = v_path,
      updated_at = now()
  where install_id = v_row.install_id;
end;
$$;

revoke all on function public.bolting_waiver_store_document(text, text) from public, anon, authenticated;
grant execute on function public.bolting_waiver_store_document(text, text) to service_role;
