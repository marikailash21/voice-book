-- ===========================================================================
-- VoiceBook — Package contents for inventory products
--
-- Adds fields to distinguish selling unit from physical package contents.
-- Example: Butter sold as "packet" where 1 packet = 100 g.
-- ===========================================================================

alter table public.products
  add column if not exists content_qty numeric(12,3),
  add column if not exists content_unit text;

create index if not exists products_content_unit_idx on public.products(content_unit);

-- Comment documentation
comment on column public.products.content_qty is 'Physical quantity inside one selling unit (e.g. 100 for a 100g butter packet)';
comment on column public.products.content_unit is 'Unit of the package content (e.g. g, ml, kg, litre)';
