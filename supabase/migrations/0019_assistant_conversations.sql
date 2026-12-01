-- ===========================================================================
-- VoiceBook — Gemini Business Assistant conversations
--
-- Separate conversation storage for the AI Business Assistant (distinct from
-- sale conversations). Stores user questions, assistant answers, tool calls,
-- and TTS audio references. Shop-scoped with RLS.
-- ===========================================================================

create table if not exists public.assistant_conversations (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops(id) on delete cascade,
  title           text not null default 'Assistant Conversation',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists assistant_conversations_shop_idx
  on public.assistant_conversations(shop_id, created_at desc);

-- ===========================================================================
-- assistant_messages — each turn (user question / assistant answer)
-- ===========================================================================

create table if not exists public.assistant_messages (
  id                 uuid primary key default gen_random_uuid(),
  conversation_id    uuid not null references public.assistant_conversations(id) on delete cascade,
  shop_id            uuid not null references public.shops(id) on delete cascade,
  role               text not null check (role in ('user', 'assistant')),
  content            text not null,
  language           text not null default 'en',
  tool_name          text,
  tool_args          jsonb,
  tool_result        jsonb,
  audio_reference    text,
  created_at         timestamptz not null default now()
);

create index if not exists assistant_messages_conversation_idx
  on public.assistant_messages(conversation_id, created_at);
create index if not exists assistant_messages_shop_idx
  on public.assistant_messages(shop_id, created_at desc);

-- ===========================================================================
-- RLS
-- ===========================================================================

alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;

drop policy if exists assistant_conversations_all on public.assistant_conversations;
create policy assistant_conversations_all on public.assistant_conversations
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

drop policy if exists assistant_messages_all on public.assistant_messages;
create policy assistant_messages_all on public.assistant_messages
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

-- ===========================================================================
-- Privileges
-- ===========================================================================

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
