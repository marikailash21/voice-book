-- ===========================================================================
-- VoiceBook — sale_items unit column
-- Add unit column to sale_items to record the unit of measure at time of sale.
-- ===========================================================================

alter table public.sale_items add column if not exists unit text;

-- Index for reporting by unit
create index if not exists sale_items_unit_idx on public.sale_items(unit);
