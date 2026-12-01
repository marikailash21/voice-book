-- ===========================================================================
-- VoiceBook — Measurement type and base unit for universal pricing (Part 1)
--
-- Adds fields to explicitly define how a product is measured and priced:
--   * measurement_type: 'mass' | 'volume' | 'count'
--   * base_unit: 'g' | 'ml' | 'pcs' — the primary pricing basis
--
-- This enables automatic base-unit price derivation and prevents
-- mass/volume confusion. Existing products keep their exact meaning.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Measurement type: mass, volume, or count
-- ---------------------------------------------------------------------------
create type public.measurement_type as enum ('mass', 'volume', 'count');

alter table public.products
  add column if not exists measurement_type public.measurement_type;

-- Backfill existing products based on their unit
update public.products
   set measurement_type = case
     when lower(unit) in ('kg', 'kgs', 'kilo', 'kilogram', 'kilograms', 'g', 'gm', 'gms', 'gram', 'grams') then 'mass'::public.measurement_type
     when lower(unit) in ('litre', 'liter', 'liters', 'litres', 'ltr', 'ltrs', 'l', 'ml', 'mls', 'millilitre', 'milliliter', 'millilitres', 'milliliters') then 'volume'::public.measurement_type
     when lower(unit) in ('pcs', 'piece', 'pieces', 'pc', 'nos', 'dozen', 'dozens') then 'count'::public.measurement_type
     else 'count'::public.measurement_type
   end
 where measurement_type is null;

comment on column public.products.measurement_type is
  'Physical dimension of the product: mass (weight), volume, or count (pieces).';

-- ---------------------------------------------------------------------------
-- 2. Base unit: the primary pricing basis (g, ml, pcs)
-- ---------------------------------------------------------------------------
alter table public.products
  add column if not exists base_unit text;

-- Backfill based on measurement_type
update public.products
   set base_unit = case
     when measurement_type = 'mass' then 'g'
     when measurement_type = 'volume' then 'ml'
     when measurement_type = 'count' then 'pcs'
     else 'pcs'
   end
 where base_unit is null;

comment on column public.products.base_unit is
  'Primary pricing basis unit: g (mass), ml (volume), or pcs (count). All proportional prices derive from this.';

-- ---------------------------------------------------------------------------
-- 3. Index for querying by measurement type
-- ---------------------------------------------------------------------------
create index if not exists products_measurement_type_idx on public.products(measurement_type);