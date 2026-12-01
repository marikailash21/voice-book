-- ===========================================================================
-- VoiceBook — Package variant columns for draft sale items
--
-- Adds variant reference columns to sale_draft_items so that in-progress
-- packaged sales can be recovered across sessions. Additive migration.
-- ===========================================================================

alter table public.sale_draft_items
  add column if not exists variant_id uuid references public.product_package_variants(id) on delete set null;

alter table public.sale_draft_items
  add column if not exists variant_content_qty numeric(12,3);

alter table public.sale_draft_items
  add column if not exists variant_content_unit text;

create index if not exists sale_draft_items_variant_idx on public.sale_draft_items(variant_id);

comment on column public.sale_draft_items.variant_id is
  'Selected package variant for this draft sale line.';
comment on column public.sale_draft_items.variant_content_qty is
  'Variant content quantity at time of draft.';
comment on column public.sale_draft_items.variant_content_unit is
  'Variant content unit at time of draft.';
