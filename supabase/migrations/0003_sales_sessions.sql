-- ===========================================================================
-- VoiceBook — sales sessions (multi-customer session management)
-- Each customer gets an identifiable session (Customer 1, Customer 2, ...).
-- Sessions can be active, paused, queued or completed.
-- ===========================================================================

create table if not exists public.sales_sessions (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  session_no  int not null,                                    -- 1, 2, 3 ...
  customer_label text not null default 'Customer',            -- e.g. "Customer 1"
  customer_id uuid references public.customers(id) on delete set null,
  status      text not null default 'active'                 -- active, paused, queued, completed
                                                                   check (status in ('active','paused','queued','completed')),
  total_paise bigint not null default 0 check (total_paise >= 0),
  payment_method text,                                         -- cash, upi, card, credit
  payment_status text not null default 'pending'              -- pending, paid, failed
                                                                   check (payment_status in ('pending','paid','failed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists sales_sessions_shop_status_idx
  on public.sales_sessions(shop_id, status, created_at desc);
create index if not exists sales_sessions_shop_no_idx
  on public.sales_sessions(shop_id, session_no);

-- Link each sale to a session.
alter table public.sales add column if not exists session_id uuid references public.sales_sessions(id) on delete set null;
create index if not exists sales_session_idx on public.sales(session_id);

-- Mark sale items as cancelled (corrections keep history, excluded from bill).
alter table public.sale_items add column if not exists cancelled boolean not null default false;
create index if not exists sale_items_cancelled_idx on public.sale_items(sale_id, cancelled);

-- RLS
alter table public.sales_sessions enable row level security;

drop policy if exists sales_sessions_all on public.sales_sessions;
create policy sales_sessions_all on public.sales_sessions
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

-- ===========================================================================
-- RPC: create_sales_session
-- ===========================================================================
create or replace function public.create_sales_session(
  p_shop_id uuid,
  p_customer_label text default null,
  p_customer_id uuid default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_session_id uuid;
  v_next_no int;
  v_label text;
  v_existing_active uuid;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  -- Determine next session number for this shop.
  select coalesce(max(session_no), 0) + 1 into v_next_no
    from public.sales_sessions
   where shop_id = p_shop_id;

  v_label := coalesce(nullif(p_customer_label, ''), 'Customer ' || v_next_no);

  -- If there is an active session, auto-pause it (queue the new customer).
  select id into v_existing_active
    from public.sales_sessions
   where shop_id = p_shop_id and status = 'active'
   limit 1;

  if v_existing_active is not null then
    update public.sales_sessions
       set status = 'queued', updated_at = now()
     where id = v_existing_active;
  end if;

  insert into public.sales_sessions (shop_id, session_no, customer_label, customer_id, status)
  values (p_shop_id, v_next_no, v_label, p_customer_id, 'active')
  returning id into v_session_id;

  return jsonb_build_object(
    'session_id', v_session_id,
    'session_no', v_next_no,
    'customer_label', v_label,
    'status', 'active'
  );
end $$;

-- ===========================================================================
-- RPC: switch_sales_session
-- ===========================================================================
create or replace function public.switch_sales_session(
  p_shop_id uuid,
  p_session_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_session public.sales_sessions;
  v_previous uuid;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  select * into v_session
    from public.sales_sessions
   where id = p_session_id and shop_id = p_shop_id;

  if v_session.id is null then
    raise exception 'session not found' using errcode = '22023';
  end if;

  -- Pause any currently active session.
  select id into v_previous
    from public.sales_sessions
   where shop_id = p_shop_id and status = 'active'
     and id <> p_session_id
   limit 1;

  if v_previous is not null then
    update public.sales_sessions
       set status = 'queued', updated_at = now()
     where id = v_previous;
  end if;

  update public.sales_sessions
     set status = 'active', updated_at = now()
   where id = p_session_id;

  return jsonb_build_object(
    'session_id', v_session.id,
    'session_no', v_session.session_no,
    'customer_label', v_session.customer_label,
    'status', 'active'
  );
end $$;

-- ===========================================================================
-- RPC: pause_sales_session
-- ===========================================================================
create or replace function public.pause_sales_session(
  p_shop_id uuid,
  p_session_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_session public.sales_sessions;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  select * into v_session
    from public.sales_sessions
   where id = p_session_id and shop_id = p_shop_id;

  if v_session.id is null then
    raise exception 'session not found' using errcode = '22023';
  end if;

  update public.sales_sessions
     set status = 'paused', updated_at = now()
   where id = p_session_id;

  return jsonb_build_object('session_id', v_session.id, 'status', 'paused');
end $$;

-- ===========================================================================
-- RPC: complete_sales_session
-- ===========================================================================
create or replace function public.complete_sales_session(
  p_shop_id uuid,
  p_session_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_session public.sales_sessions;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  select * into v_session
    from public.sales_sessions
   where id = p_session_id and shop_id = p_shop_id;

  if v_session.id is null then
    raise exception 'session not found' using errcode = '22023';
  end if;

  update public.sales_sessions
     set status = 'completed', updated_at = now()
   where id = p_session_id;

  return jsonb_build_object('session_id', v_session.id, 'status', 'completed');
end $$;

-- ===========================================================================
-- RPC: list_sales_sessions
-- ===========================================================================
create or replace function public.list_sales_sessions(
  p_shop_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v jsonb;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  select jsonb_agg(
           jsonb_build_object(
             'id', id,
             'session_no', session_no,
             'customer_label', customer_label,
             'customer_id', customer_id,
             'status', status,
             'total_paise', total_paise,
             'payment_method', payment_method,
             'payment_status', payment_status,
             'created_at', created_at,
             'updated_at', updated_at
           )
           order by session_no
         )
    into v
    from public.sales_sessions
   where shop_id = p_shop_id;

  return coalesce(v, '[]'::jsonb);
end $$;

-- ===========================================================================
-- RPC: cancel_sale_item (mark as cancelled, keep history)
-- ===========================================================================
create or replace function public.cancel_sale_item(
  p_shop_id uuid,
  p_sale_item_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_item public.sale_items;
  v_sale public.sales;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  select * into v_item
    from public.sale_items
   where id = p_sale_item_id;

  if v_item.id is null then
    raise exception 'sale item not found' using errcode = '22023';
  end if;

  select * into v_sale
    from public.sales
   where id = v_item.sale_id and shop_id = p_shop_id;

  if v_sale.id is null then
    raise exception 'sale not found in shop' using errcode = '22023';
  end if;

  update public.sale_items
     set cancelled = true
   where id = p_sale_item_id;

  return jsonb_build_object(
    'sale_item_id', p_sale_item_id,
    'cancelled', true,
    'name_snapshot', v_item.name_snapshot,
    'line_total_paise', v_item.line_total_paise
  );
end $$;

-- ===========================================================================
-- RPC: confirm_sale_payment
-- Mark a session's payment as paid (for UPI/Card pending payments)
-- ===========================================================================
create or replace function public.confirm_sale_payment(
  p_shop_id uuid,
  p_session_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_session public.sales_sessions;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  select * into v_session
    from public.sales_sessions
   where id = p_session_id and shop_id = p_shop_id;

  if v_session.id is null then
    raise exception 'session not found' using errcode = '22023';
  end if;

  if v_session.status <> 'active' then
    raise exception 'session is not active' using errcode = '22023';
  end if;

  update public.sales_sessions
     set payment_status = 'paid',
         status = 'completed',
         updated_at = now()
   where id = p_session_id;

  return jsonb_build_object('session_id', p_session_id, 'payment_status', 'paid', 'status', 'completed');
end $$;

-- Privileges
revoke execute on function public.create_sales_session(uuid,text,uuid) from public, anon;
revoke execute on function public.switch_sales_session(uuid,uuid) from public, anon;
revoke execute on function public.pause_sales_session(uuid,uuid) from public, anon;
revoke execute on function public.complete_sales_session(uuid,uuid) from public, anon;
revoke execute on function public.list_sales_sessions(uuid) from public, anon;
revoke execute on function public.cancel_sale_item(uuid,uuid) from public, anon;
revoke execute on function public.confirm_sale_payment(uuid,uuid) from public, anon;

grant execute on function public.create_sales_session(uuid,text,uuid) to authenticated, service_role;
grant execute on function public.switch_sales_session(uuid,uuid) to authenticated, service_role;
grant execute on function public.pause_sales_session(uuid,uuid) to authenticated, service_role;
grant execute on function public.complete_sales_session(uuid,uuid) to authenticated, service_role;
grant execute on function public.list_sales_sessions(uuid) to authenticated, service_role;
grant execute on function public.cancel_sale_item(uuid,uuid) to authenticated, service_role;
grant execute on function public.confirm_sale_payment(uuid,uuid) to authenticated, service_role;
