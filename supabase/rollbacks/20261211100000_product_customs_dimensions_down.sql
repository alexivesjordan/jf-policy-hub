-- Drops the Cin7 dimension columns and the product-customs sync.
-- HS code, origin, material, and net weight stay.
-- When the migration was applied from this file, it also removes version 20261211100000.
-- New file only. Do not apply to production.

drop function if exists public.logistics_sync_product_customs(jsonb);
drop function if exists logistics.customs_measure(jsonb);

alter table logistics.product_customs
  drop constraint if exists product_customs_length_check,
  drop constraint if exists product_customs_width_check,
  drop constraint if exists product_customs_height_check,
  drop constraint if exists product_customs_dimension_unit_check;

alter table logistics.product_customs
  drop column if exists length,
  drop column if exists width,
  drop column if exists height,
  drop column if exists dimension_unit;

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
    'netWeightKg', net_weight_kg
  )), '[]'::jsonb)
  from logistics.product_customs
  where logistics.can_use()
    and sku = any (p_skus);
$$;

delete from supabase_migrations.schema_migrations
where version = '20261211100000';
