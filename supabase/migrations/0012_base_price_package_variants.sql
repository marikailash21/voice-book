-- ===========================================================================
-- VoiceBook — Base price per g/ml/pcs, selling mode, and package variants
--
-- Adds fields for universal base-unit pricing and multiple package variants.
--   * base_price_paise: Primary price per base unit (g for mass, ml for volume, pcs for count)
--   * selling_mode: loose | packaged | both
--   * product_package_variants: Multiple package variants per product
--
-- Additive migration. Existing products keep their exact meaning.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Add base_price_paise column (primary price per base unit)
-- ---------------------------------------------------------------------------
alter table public.products
  add column if not exists base_price_paise bigint;

comment on column public.products.base_price_paise is
  'Primary price per base unit (g for mass, ml for volume, pcs for count). Derived price per selling unit from this.';

-- ---------------------------------------------------------------------------
-- 2. Add selling_mode column
-- ---------------------------------------------------------------------------
create type public.selling_mode as enum ('loose', 'packaged', 'both');

alter table public.products
  add column if not exists selling_mode public.selling_mode;

-- Backfill: products with content_qty/content_unit are packaged, others are loose
update public.products
   set selling_mode = case
     when content_qty is not null and content_unit is not null then 'packaged'::public.selling_mode
     else 'loose'::public.selling_mode
   end
 where selling_mode is null;

comment on column public.products.selling_mode is
  'Whether the product can be sold loose, in packages, or both.';

-- ---------------------------------------------------------------------------
-- 3. Product package variants table
-- ---------------------------------------------------------------------------
create table if not exists public.product_package_variants (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references public.products(id) on delete cascade,
  shop_id         uuid not null references public.shops(id) on delete cascade,
  package_name    text not null,
  content_qty     numeric(12,3) not null check (content_qty > 0),
  content_unit    text not null,
  price_paise     bigint not null check (price_paise >= 0),
  stock_qty       numeric(12,3) not null default 0,
  stock_unit      text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

create index if not exists product_package_variants_product_idx on public.product_package_variants(product_id);
create index if not exists product_package_variants_shop_idx on public.product_package_variants(shop_id);

comment on column public.product_package_variants.content_unit is
  'Physical unit of package contents (g, ml, pcs, etc.)';
comment on column public.product_package_variants.price_paise is
  'Selling price for this package variant.';
comment on column public.product_package_variants.stock_unit is
  'Unit in which package stock is tracked (defaults to product stock_unit).';

-- ---------------------------------------------------------------------------
-- 4. Index for querying active variants by product
-- ---------------------------------------------------------------------------
create index if not exists product_package_variants_active_idx
  on public.product_package_variants(product_id, is_active);
