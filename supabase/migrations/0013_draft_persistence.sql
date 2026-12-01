-- ===========================================================================
-- VoiceBook — Persistent draft sale items for conversation recovery
--
-- Stores draft sale line items linked to a conversation, so an unfinished
-- sale survives navigation, refresh, and browser restart.
-- ===========================================================================

create table if not exists public.sale_draft_items (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.sale_conversations(id) on delete cascade,
  shop_id         uuid not null references public.shops(id) on delete cascade,
  product_id      uuid references public.products(id) on delete set null,
  name_snapshot   text not null,
  name_ta         text,
  spoken          text,
  qty             numeric(12,3) not null check (qty > 0),
  unit            text not null,
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  normalized_qty  numeric(12,3),
  normalized_unit text,
  conversion_explanation text,
  clarification_needed boolean not null default false,
  clarification_reason text,
  confidence      text,
  matched_via     text,
  line_total_paise bigint not null check (line_total_paise >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (shop_id) references public.shops(id) on delete cascade
);

create index if not exists sale_draft_items_conversation_idx
  on public.sale_draft_items(conversation_id, created_at);
create index if not exists sale_draft_items_shop_idx
  on public.sale_draft_items(shop_id, created_at desc);

comment on column public.sale_draft_items.qty is 'Requested quantity in requested unit';
comment on column public.sale_draft_items.unit is 'Requested unit (e.g. g, ml, pcs)';
comment on column public.sale_draft_items.normalized_qty is 'Normalised quantity in selling units for stock deduction';
comment on column public.sale_draft_items.normalized_unit is 'Normalised unit in selling units';
comment on column public.sale_draft_items.conversion_explanation is 'Human-readable conversion explanation';

-- RLS
alter table public.sale_draft_items enable row level security;

drop policy if exists sale_draft_items_all on public.sale_draft_items;
create policy sale_draft_items_all on public.sale_draft_items
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

-- Privileges
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
