-- ===========================================================================
-- VoiceBook — Measurement type and base unit for universal pricing (Part 2)
--
-- Add check constraints after backfilling data
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Add check constraint to ensure base_unit matches measurement_type
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_base_unit_matches_type'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_base_unit_matches_type
      check (
        (measurement_type = 'mass' and base_unit = 'g')
        or (measurement_type = 'volume' and base_unit = 'ml')
        or (measurement_type = 'count' and base_unit = 'pcs')
        or measurement_type is null
      );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Add check constraint: content_unit must be compatible with measurement_type
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_content_unit_compatible'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_content_unit_compatible
      check (
        content_unit is null
        or (measurement_type = 'mass' and content_unit in ('g', 'kg'))
        or (measurement_type = 'volume' and content_unit in ('ml', 'litre'))
        or (measurement_type = 'count' and content_unit in ('pcs', 'dozen'))
        or measurement_type is null
      );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Add check constraint: stock_unit must be compatible with measurement_type
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_stock_unit_compatible'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_stock_unit_compatible
      check (
        stock_unit is null
        or (measurement_type = 'mass' and stock_unit in ('g', 'kg'))
        or (measurement_type = 'volume' and stock_unit in ('ml', 'litre'))
        or (measurement_type = 'count' and stock_unit in ('pcs', 'dozen', 'packet', 'bottle', 'box', 'bag', 'sachet', 'cover', 'tin', 'jar'))
        or measurement_type is null
      );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Add check constraint: unit (selling unit) must be compatible with measurement_type
-- ---------------------------------------------------------------------------
-- Allow container units (packet, bottle, etc.) for mass/volume products when
-- they have package content defined (content_unit is not null)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_unit_compatible'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_unit_compatible
      check (
        measurement_type is null
        or (measurement_type = 'mass' and lower(unit) in ('kg', 'kgs', 'kilo', 'kilogram', 'kilograms', 'g', 'gm', 'gms', 'gram', 'grams', 'packet', 'packets', 'pkt', 'pkts', 'bottle', 'bottles', 'box', 'boxes', 'bag', 'bags', 'sachet', 'sachets', 'cover', 'covers', 'tin', 'tins', 'jar', 'jars'))
        or (measurement_type = 'volume' and lower(unit) in ('litre', 'liter', 'liters', 'litres', 'ltr', 'ltrs', 'l', 'ml', 'mls', 'millilitre', 'milliliter', 'millilitres', 'milliliters', 'packet', 'packets', 'pkt', 'pkts', 'bottle', 'bottles', 'box', 'boxes', 'bag', 'bags', 'sachet', 'sachets', 'cover', 'covers', 'tin', 'tins', 'jar', 'jars'))
        or (measurement_type = 'count' and lower(unit) in ('pcs', 'piece', 'pieces', 'pc', 'nos', 'dozen', 'dozens', 'packet', 'packets', 'pkt', 'pkts', 'bottle', 'bottles', 'box', 'boxes', 'bag', 'bags', 'sachet', 'sachets', 'cover', 'covers', 'tin', 'tins', 'jar', 'jars'))
      );
  end if;
end $$;