-- Drops install-quote columns from the product cache and restores the dimension-only sync.
-- HS code, origin, material, net weight, and dimensions stay.
-- When the migration was applied from this file, it also removes version 20261211140000.
-- New file only. Do not apply to production.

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

alter table logistics.product_customs
  drop constraint if exists product_customs_category_check,
  drop constraint if exists product_customs_uom_check,
  drop constraint if exists product_customs_tiles_per_pack_check;

alter table logistics.product_customs
  drop column if exists category,
  drop column if exists uom,
  drop column if exists tiles_per_pack,
  drop column if exists weight_ignored,
  drop column if exists attributes_synced_at;

delete from supabase_migrations.schema_migrations
where version = '20261211140000';
