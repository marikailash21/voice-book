-- ===========================================================================
-- VoiceBook — Conversation-backed sales entry
-- Store conversation history (voice/text) linked to sales sessions and bills.
-- ===========================================================================

create table if not exists public.sale_conversations (
  id             uuid primary key default gen_random_uuid(),
  shop_id        uuid not null,
  sale_session_id uuid,
  sale_id        uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (shop_id) references public.shops(id) on delete cascade,
  foreign key (sale_session_id) references public.sales_sessions(id) on delete cascade,
  foreign key (sale_id) references public.sales(id) on delete cascade
);

create index if not exists sale_conversations_shop_idx
  on public.sale_conversations(shop_id, created_at desc);
create index if not exists sale_conversations_session_idx
  on public.sale_conversations(sale_session_id, created_at desc);
create index if not exists sale_conversations_sale_idx
  on public.sale_conversations(sale_id, created_at desc);

-- ===========================================================================
-- sale_utterances — each spoken/typed input entry
-- ===========================================================================

create table if not exists public.sale_utterances (
  id                 uuid primary key default gen_random_uuid(),
  conversation_id    uuid not null,
  shop_id            uuid not null,
  input_type         text not null,
  original_transcription text not null,
  language           text not null default 'en',
  audio_reference    text,
  processing_status  text not null,
  created_at         timestamptz not null default now(),
  foreign key (conversation_id) references public.sale_conversations(id) on delete cascade,
  foreign key (shop_id) references public.shops(id) on delete cascade,
  check (input_type in ('voice','text')),
  check (processing_status in ('pending','transcribing','extracted','matched','clarification_needed','corrected','included','cancelled','failed'))
);

create index if not exists sale_utterances_conversation_idx
  on public.sale_utterances(conversation_id, created_at);
create index if not exists sale_utterances_shop_idx
  on public.sale_utterances(shop_id, created_at desc);
create index if not exists sale_utterances_status_idx
  on public.sale_utterances(processing_status);

-- ===========================================================================
-- sale_extractions — structured extraction result per utterance
-- ===========================================================================

create table if not exists public.sale_extractions (
  id               uuid primary key default gen_random_uuid(),
  utterance_id     uuid not null,
  shop_id          uuid not null,
  spoken_product   text,
  spoken_qty       numeric(12,3),
  spoken_unit      text,
  matched_product_id uuid,
  normalized_qty   numeric(12,3),
  normalized_unit  text,
  confidence       text,
  clarification_needed boolean not null default false,
  correction_status text not null default 'original',
  line_total_paise bigint,
  included_in_bill boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (utterance_id) references public.sale_utterances(id) on delete cascade,
  foreign key (shop_id) references public.shops(id) on delete cascade,
  foreign key (matched_product_id) references public.products(id) on delete set null,
  check (confidence in ('high','medium','low','ambiguous')),
  check (correction_status in ('original','corrected','rejected','cancelled'))
);

create index if not exists sale_extractions_utterance_idx
  on public.sale_extractions(utterance_id);
create index if not exists sale_extractions_shop_idx
  on public.sale_extractions(shop_id, created_at desc);
create index if not exists sale_extractions_product_idx
  on public.sale_extractions(matched_product_id);

-- ===========================================================================
-- correction_history — audit trail of extraction corrections
-- ===========================================================================

create table if not exists public.correction_history (
  id               uuid primary key default gen_random_uuid(),
  utterance_id     uuid not null,
  shop_id          uuid not null,
  previous_extraction jsonb,
  corrected_extraction jsonb,
  correction_source text not null,
  created_at       timestamptz not null default now(),
  foreign key (utterance_id) references public.sale_utterances(id) on delete cascade,
  foreign key (shop_id) references public.shops(id) on delete cascade,
  check (correction_source in ('owner','system'))
);

create index if not exists correction_history_utterance_idx
  on correction_history(utterance_id, created_at);

-- ===========================================================================
-- RLS
-- ===========================================================================

alter table public.sale_conversations enable row level security;
alter table public.sale_utterances enable row level security;
alter table public.sale_extractions enable row level security;
alter table public.correction_history enable row level security;

drop policy if exists sale_conversations_all on public.sale_conversations;
create policy sale_conversations_all on public.sale_conversations
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

drop policy if exists sale_utterances_all on public.sale_utterances;
create policy sale_utterances_all on public.sale_utterances
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

drop policy if exists sale_extractions_all on public.sale_extractions;
create policy sale_extractions_all on public.sale_extractions
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

drop policy if exists correction_history_all on public.correction_history;
create policy correction_history_all on public.correction_history
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

-- ===========================================================================
-- Privileges
-- ===========================================================================

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
