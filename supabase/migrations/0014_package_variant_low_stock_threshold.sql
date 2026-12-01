-- ===========================================================================
-- VoiceBook — Package variant low-stock threshold
--
-- Adds an independent low-stock threshold to every package variant so that
-- each variant (e.g. 100 g, 200 g, 500 g coffee) can have its own alert level.
-- Additive migration. Existing products and variants are preserved.
-- ===========================================================================

alter table public.product_package_variants
  add column if not exists low_stock_threshold numeric(12,3) not null default 5;

comment on column public.product_package_variants.low_stock_threshold is
  'Low-stock alert threshold for this package variant, in packets (content units).';

create index if not exists product_package_variants_low_stock_idx
  on public.product_package_variants(product_id, low_stock_threshold);
