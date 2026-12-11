-- Cin7 product dimensions on the customs cache.
-- The daily product sync fills HS code, origin, kilogram weight, and these dimensions
-- so a commercial invoice does not call Cin7 once per SKU.
-- Length, width, and height are the Cin7 product size. They are not a shipping carton.
-- Depends on logistics.product_customs from 20261121100000.
-- New file only. Do not apply to production.

alter table logistics.product_customs
  add column length numeric(12,3),
  add column width numeric(12,3),
  add column height numeric(12,3),
  add column dimension_unit text,
  add constraint product_customs_length_check check (length is null or (length > 0 and length <= 1000000)),
  add constraint product_customs_width_check check (width is null or (width > 0 and width <= 1000000)),
  add constraint product_customs_height_check check (height is null or (height > 0 and height <= 1000000)),
  add constraint product_customs_dimension_unit_check check (
    dimension_unit is null
    or (char_length(dimension_unit) between 1 and 16 and dimension_unit !~ '[[:cntrl:]]')
  );

comment on column logistics.product_customs.length is
  'Cin7 product Length. Not a shipping carton. Null when Cin7 has none.';
comment on column logistics.product_customs.width is
  'Cin7 product Width. Not a shipping carton. Null when Cin7 has none.';
comment on column logistics.product_customs.height is
  'Cin7 product Height. Not a shipping carton. Null when Cin7 has none.';
comment on column logistics.product_customs.dimension_unit is
  'Cin7 DimensionsUnits, such as cm or mm. Null when Cin7 has none.';

create or replace function logistics.customs_measure(p_value jsonb)
returns numeric
language sql
immutable
set search_path = pg_catalog
as $$
  select case
    when jsonb_typeof(p_value) = 'number'
      and (p_value #>> '{}')::numeric > 0
      and (p_value #>> '{}')::numeric <= 1000000
    then (p_value #>> '{}')::numeric
    else null
  end;
$$;

comment on function logistics.customs_measure(jsonb) is
  'A positive Cin7 measure, or null. Values above 1000000 are ignored.';

revoke all on function logistics.customs_measure(jsonb) from public, anon, authenticated;
grant execute on function logistics.customs_measure(jsonb) to service_role;

create or replace function public.logistics_product_customs(p_skus text[])
returns jsonb
language sql
stable
security definer
set search_path = logistics, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'sku', sku,
    'hsCode', hs_code,
    'origin', country_of_origin,
    'material', material,
    'netWeightKg', net_weight_kg,
    'length', length,
    'width', width,
    'height', height,
    'dimensionUnit', dimension_unit
  )), '[]'::jsonb)
  from logistics.product_customs
  where logistics.can_use()
    and sku = any (p_skus);
$$;

create or replace function public.logistics_sync_product_customs(p_rows jsonb)
returns integer
language plpgsql
security invoker
set search_path = logistics, public
as $$
declare
  v_row jsonb;
  v_count integer := 0;
  v_sku text;
  v_hs text;
  v_origin text;
  v_unit text;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'app: Only the product sync can save customs.';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'app: Product sync must be a list.';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'app: Sync batch is too large.';
  end if;
  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_sku := nullif(trim(coalesce(v_row->>'sku', '')), '');
    if v_sku is null or char_length(v_sku) > 80 or v_sku ~ '[[:cntrl:]]' then
      continue;
    end if;
    v_hs := nullif(trim(coalesce(v_row->>'hs_code', '')), '');
    if v_hs is not null and v_hs !~ '^[0-9]{10}$' then
      v_hs := null;
    end if;
    v_origin := upper(nullif(trim(coalesce(v_row->>'country_of_origin', '')), ''));
    if v_origin is not null and v_origin !~ '^[A-Z]{2}$' then
      v_origin := null;
    end if;
    v_unit := nullif(left(trim(coalesce(v_row->>'dimension_unit', '')), 16), '');
    if v_unit is not null and v_unit ~ '[[:cntrl:]]' then
      v_unit := null;
    end if;
    insert into logistics.product_customs (
      sku, hs_code, country_of_origin, net_weight_kg, length, width, height, dimension_unit, updated_at
    ) values (
      v_sku,
      v_hs,
      v_origin,
      logistics.customs_measure(v_row->'net_weight_kg'),
      logistics.customs_measure(v_row->'length'),
      logistics.customs_measure(v_row->'width'),
      logistics.customs_measure(v_row->'height'),
      v_unit,
      now()
    )
    on conflict (sku) do update
    set hs_code = case
          when logistics.product_customs.updated_by is null
            then coalesce(excluded.hs_code, logistics.product_customs.hs_code)
          else coalesce(logistics.product_customs.hs_code, excluded.hs_code)
        end,
        country_of_origin = case
          when logistics.product_customs.updated_by is null
            then coalesce(excluded.country_of_origin, logistics.product_customs.country_of_origin)
          else coalesce(logistics.product_customs.country_of_origin, excluded.country_of_origin)
        end,
        net_weight_kg = case
          when logistics.product_customs.updated_by is null
            then coalesce(excluded.net_weight_kg, logistics.product_customs.net_weight_kg)
          else coalesce(logistics.product_customs.net_weight_kg, excluded.net_weight_kg)
        end,
        length = coalesce(excluded.length, logistics.product_customs.length),
        width = coalesce(excluded.width, logistics.product_customs.width),
        height = coalesce(excluded.height, logistics.product_customs.height),
        dimension_unit = coalesce(excluded.dimension_unit, logistics.product_customs.dimension_unit),
        updated_at = now();
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

comment on function public.logistics_sync_product_customs(jsonb) is
  'Daily Cin7 product sync. A row nobody has edited takes Cin7 values. A row saved from an invoice keeps its HS code, origin, and weight, and still gains dimensions. Service role only.';

revoke all on function public.logistics_sync_product_customs(jsonb) from public, anon, authenticated;
grant execute on function public.logistics_sync_product_customs(jsonb) to service_role;
