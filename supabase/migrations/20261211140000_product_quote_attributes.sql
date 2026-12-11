-- Install-quote attributes on the Cin7 product cache.
-- The daily product sync already stores HS code, origin, kilogram weight, and dimensions.
-- Category, unit of measure, tiles per pack, and a non-kilogram weight flag are added
-- so an install quote does not call Cin7 once per SKU.
-- attributes_synced_at stays null on older customs rows. Those SKUs still fall back to Cin7
-- until the next product sync writes the new fields.
-- Depends on logistics.product_customs and logistics_sync_product_customs from 20261211100000.
-- New file only. Do not apply to production.

alter table logistics.product_customs
  add column if not exists category text,
  add column if not exists uom text,
  add column if not exists tiles_per_pack numeric(12,3),
  add column if not exists weight_ignored boolean not null default false,
  add column if not exists attributes_synced_at timestamptz;

comment on column logistics.product_customs.category is
  'Cin7 product Category. Refreshed by the daily sync. Null when Cin7 has none.';
comment on column logistics.product_customs.uom is
  'Cin7 product UOM. Refreshed by the daily sync. Null when Cin7 has none.';
comment on column logistics.product_customs.tiles_per_pack is
  'Tiles in one pack, box, carton, or case. Null when Cin7 has none.';
comment on column logistics.product_customs.weight_ignored is
  'True when Cin7 sent a positive weight that was not in kilograms.';
comment on column logistics.product_customs.attributes_synced_at is
  'When the daily sync last stored install attributes. Null means this row is customs-only and a quote must still read the product from Cin7.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_customs_category_check'
      and conrelid = 'logistics.product_customs'::regclass
  ) then
    alter table logistics.product_customs
      add constraint product_customs_category_check check (
        category is null
        or (char_length(category) between 1 and 120 and category !~ '[[:cntrl:]]')
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_customs_uom_check'
      and conrelid = 'logistics.product_customs'::regclass
  ) then
    alter table logistics.product_customs
      add constraint product_customs_uom_check check (
        uom is null
        or (char_length(uom) between 1 and 32 and uom !~ '[[:cntrl:]]')
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_customs_tiles_per_pack_check'
      and conrelid = 'logistics.product_customs'::regclass
  ) then
    alter table logistics.product_customs
      add constraint product_customs_tiles_per_pack_check check (
        tiles_per_pack is null or (tiles_per_pack > 0 and tiles_per_pack <= 1000000)
      );
  end if;
end $$;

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
    'dimensionUnit', dimension_unit,
    'category', category,
    'uom', uom,
    'tilesPerPack', tiles_per_pack,
    'weightIgnored', weight_ignored,
    'attributesSyncedAt', attributes_synced_at
  )), '[]'::jsonb)
  from logistics.product_customs
  where (
      coalesce(auth.role(), '') = 'service_role'
      or logistics.can_use()
    )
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
  v_category text;
  v_uom text;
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
    v_category := nullif(left(trim(coalesce(v_row->>'category', '')), 120), '');
    if v_category is not null and v_category ~ '[[:cntrl:]]' then
      v_category := null;
    end if;
    v_uom := nullif(left(trim(coalesce(v_row->>'uom', '')), 32), '');
    if v_uom is not null and v_uom ~ '[[:cntrl:]]' then
      v_uom := null;
    end if;
    insert into logistics.product_customs (
      sku, hs_code, country_of_origin, net_weight_kg, length, width, height, dimension_unit,
      category, uom, tiles_per_pack, weight_ignored, attributes_synced_at, updated_at
    ) values (
      v_sku,
      v_hs,
      v_origin,
      logistics.customs_measure(v_row->'net_weight_kg'),
      logistics.customs_measure(v_row->'length'),
      logistics.customs_measure(v_row->'width'),
      logistics.customs_measure(v_row->'height'),
      v_unit,
      v_category,
      v_uom,
      logistics.customs_measure(v_row->'tiles_per_pack'),
      case when v_row->>'weight_ignored' = 'true' then true else false end,
      now(),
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
        category = coalesce(excluded.category, logistics.product_customs.category),
        uom = coalesce(excluded.uom, logistics.product_customs.uom),
        tiles_per_pack = coalesce(excluded.tiles_per_pack, logistics.product_customs.tiles_per_pack),
        weight_ignored = excluded.weight_ignored,
        attributes_synced_at = now(),
        updated_at = now();
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

comment on function public.logistics_sync_product_customs(jsonb) is
  'Daily Cin7 product sync. A row nobody has edited takes Cin7 values. A row saved from an invoice keeps its HS code, origin, and weight, and still gains dimensions and install attributes. Service role only.';

revoke all on function public.logistics_sync_product_customs(jsonb) from public, anon, authenticated;
grant execute on function public.logistics_sync_product_customs(jsonb) to service_role;

revoke all on function public.logistics_product_customs(text[]) from public, anon;
grant execute on function public.logistics_product_customs(text[]) to authenticated, service_role;
