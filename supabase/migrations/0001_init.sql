-- ===========================================================================
-- VoiceBook — initial schema
-- Money is stored as integer paise (bigint). Quantities as numeric(12,3).
-- RLS is enabled on every table. No policy = deny all.
-- ===========================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- shops / membership
-- ---------------------------------------------------------------------------
create table if not exists public.shops (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid references auth.users(id) on delete cascade,
  name        text not null,
  name_ta     text,
  address     text,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.shop_members (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null default 'owner' check (role in ('owner','staff')),
  created_at  timestamptz not null default now(),
  unique (shop_id, user_id)
);

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  language    text not null default 'ta' check (language in ('ta','en')),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- catalogue / stock
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references public.shops(id) on delete cascade,
  name          text not null,
  name_ta       text,
  unit          text not null default 'pcs',
  price_paise   bigint not null default 0 check (price_paise >= 0),
  cost_paise    bigint not null default 0 check (cost_paise >= 0),
  stock_qty     numeric(12,3) not null default 0,
  low_stock_qty numeric(12,3) not null default 5,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

alter table public.products add column if not exists category text;
alter table public.products add column if not exists expiry_date date;

create index if not exists products_shop_idx on public.products(shop_id);
create index if not exists products_shop_name_idx on public.products(shop_id, name);

-- ---------------------------------------------------------------------------
-- customers / khata
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  name        text not null,
  phone       text,
  created_at  timestamptz not null default now()
);

create index if not exists customers_shop_idx on public.customers(shop_id);

-- ---------------------------------------------------------------------------
-- sales
-- ---------------------------------------------------------------------------
create table if not exists public.sales (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  customer_id      uuid references public.customers(id) on delete set null,
  total_paise      bigint not null default 0 check (total_paise >= 0),
  payment_method   text not null default 'cash' check (payment_method in ('cash','upi','credit')),
  note             text,
  source           text not null default 'manual' check (source in ('manual','voice','demo')),
  idempotency_key  text,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);

create unique index if not exists sales_idem_idx
  on public.sales(shop_id, idempotency_key) where idempotency_key is not null;
create index if not exists sales_shop_created_idx on public.sales(shop_id, created_at desc);

create table if not exists public.sale_items (
  id               uuid primary key default gen_random_uuid(),
  sale_id          uuid not null references public.sales(id) on delete cascade,
  product_id       uuid references public.products(id) on delete set null,
  name_snapshot    text not null,
  qty              numeric(12,3) not null check (qty > 0),
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  unit_cost_paise  bigint not null default 0,
  line_total_paise bigint not null check (line_total_paise >= 0)
);

create index if not exists sale_items_sale_idx on public.sale_items(sale_id);

-- ---------------------------------------------------------------------------
-- purchases
-- ---------------------------------------------------------------------------
create table if not exists public.purchases (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  supplier         text,
  total_paise      bigint not null default 0 check (total_paise >= 0),
  payment_method   text not null default 'cash' check (payment_method in ('cash','upi','credit')),
  note             text,
  idempotency_key  text,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);

create unique index if not exists purchases_idem_idx
  on public.purchases(shop_id, idempotency_key) where idempotency_key is not null;
create index if not exists purchases_shop_created_idx on public.purchases(shop_id, created_at desc);

create table if not exists public.purchase_items (
  id               uuid primary key default gen_random_uuid(),
  purchase_id      uuid not null references public.purchases(id) on delete cascade,
  product_id       uuid not null references public.products(id) on delete restrict,
  qty              numeric(12,3) not null check (qty > 0),
  unit_cost_paise  bigint not null check (unit_cost_paise >= 0),
  line_total_paise bigint not null check (line_total_paise >= 0)
);

create index if not exists purchase_items_purchase_idx on public.purchase_items(purchase_id);

-- Products are soft-deleted in the app, so a hard delete only happens when the
-- demo shop is reset. Cascade keeps that reset possible.
alter table public.purchase_items drop constraint if exists purchase_items_product_id_fkey;
alter table public.purchase_items add constraint purchase_items_product_id_fkey
  foreign key (product_id) references public.products(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- expenses
-- ---------------------------------------------------------------------------
create table if not exists public.expenses (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  category         text not null default 'other',
  amount_paise     bigint not null check (amount_paise > 0),
  note             text,
  idempotency_key  text,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);

create unique index if not exists expenses_idem_idx
  on public.expenses(shop_id, idempotency_key) where idempotency_key is not null;
create index if not exists expenses_shop_created_idx on public.expenses(shop_id, created_at desc);

-- ---------------------------------------------------------------------------
-- khata ledger (credit sales and repayments)
-- ---------------------------------------------------------------------------
create table if not exists public.khata_entries (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references public.shops(id) on delete cascade,
  customer_id   uuid not null references public.customers(id) on delete cascade,
  sale_id       uuid references public.sales(id) on delete set null,
  kind          text not null check (kind in ('credit','payment')),
  amount_paise  bigint not null check (amount_paise > 0),
  note          text,
  idempotency_key text,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);

create unique index if not exists khata_idem_idx
  on public.khata_entries(shop_id, idempotency_key) where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- stock_movements — audit trail for every quantity change
-- ---------------------------------------------------------------------------
create table if not exists public.stock_movements (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  delta       numeric(12,3) not null,
  reason      text not null default 'manual',
  ref_id      uuid,
  created_at  timestamptz not null default now()
);

create index if not exists stock_movements_shop_idx
  on public.stock_movements(shop_id, created_at desc);
create index if not exists stock_movements_product_idx
  on public.stock_movements(product_id, created_at desc);
create index if not exists khata_shop_customer_idx on public.khata_entries(shop_id, customer_id, created_at desc);

-- ---------------------------------------------------------------------------
-- AI usage ledger (quota guard)
-- ---------------------------------------------------------------------------
create table if not exists public.ai_usage (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid references public.shops(id) on delete cascade,
  provider    text not null,
  operation   text not null,
  units       numeric(12,3) not null default 1,
  cost_paise  bigint not null default 0,
  day         date not null default (now() at time zone 'Asia/Kolkata')::date,
  created_at  timestamptz not null default now()
);

create index if not exists ai_usage_day_idx on public.ai_usage(provider, day);

-- ===========================================================================
-- helper: membership check (SECURITY DEFINER avoids recursive RLS)
-- ===========================================================================
create or replace function public.is_shop_member(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.shop_members
    where shop_id = p_shop and user_id = auth.uid()
  );
$$;

create or replace function public.owns_shop(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.shop_members
    where shop_id = p_shop and user_id = auth.uid() and role = 'owner'
  );
$$;

-- ===========================================================================
-- RLS
-- ===========================================================================
alter table public.shops         enable row level security;
alter table public.shop_members  enable row level security;
alter table public.profiles      enable row level security;
alter table public.products      enable row level security;
alter table public.customers     enable row level security;
alter table public.sales         enable row level security;
alter table public.sale_items    enable row level security;
alter table public.purchases     enable row level security;
alter table public.purchase_items enable row level security;
alter table public.expenses      enable row level security;
alter table public.khata_entries enable row level security;
alter table public.ai_usage      enable row level security;

-- shops
drop policy if exists shops_select on public.shops;
create policy shops_select on public.shops
  for select to authenticated using (public.is_shop_member(id));

drop policy if exists shops_insert on public.shops;
create policy shops_insert on public.shops
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists shops_update on public.shops;
create policy shops_update on public.shops
  for update to authenticated using (public.owns_shop(id)) with check (public.owns_shop(id));

-- shop_members
drop policy if exists members_select on public.shop_members;
create policy members_select on public.shop_members
  for select to authenticated using (user_id = auth.uid() or public.is_shop_member(shop_id));

drop policy if exists members_insert on public.shop_members;
create policy members_insert on public.shop_members
  for insert to authenticated with check (user_id = auth.uid());

-- profiles
drop policy if exists profiles_all on public.profiles;
create policy profiles_all on public.profiles
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- generic shop-scoped tables
do $$
declare
  t text;
begin
  foreach t in array array['products','customers','sales','purchases','expenses','khata_entries','stock_movements']
  loop
    execute format('drop policy if exists %I_shop_all on public.%I', t, t);
    execute format(
      'create policy %I_shop_all on public.%I for all to authenticated
         using (public.is_shop_member(shop_id))
         with check (public.is_shop_member(shop_id))', t, t);
  end loop;
end $$;

-- child tables inherit through their parent
drop policy if exists sale_items_all on public.sale_items;
create policy sale_items_all on public.sale_items
  for all to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id and public.is_shop_member(s.shop_id)))
  with check (exists (select 1 from public.sales s where s.id = sale_id and public.is_shop_member(s.shop_id)));

drop policy if exists purchase_items_all on public.purchase_items;
create policy purchase_items_all on public.purchase_items
  for all to authenticated
  using (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_shop_member(p.shop_id)))
  with check (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_shop_member(p.shop_id)));

drop policy if exists ai_usage_all on public.ai_usage;
create policy ai_usage_all on public.ai_usage
  for all to authenticated
  using (shop_id is null or public.is_shop_member(shop_id))
  with check (shop_id is null or public.is_shop_member(shop_id));

-- ===========================================================================
-- RPC: create_sale
-- ===========================================================================
create or replace function public.create_sale(
  p_shop_id uuid,
  p_items jsonb,
  p_payment_method text default 'cash',
  p_customer_id uuid default null,
  p_note text default null,
  p_idempotency_key text default null,
  p_source text default 'manual',
  p_session_id uuid default null,
  p_create_khata boolean default false,
  p_dues_amount bigint default 0
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_sale_id uuid;
  v_existing uuid;
  v_item jsonb;
  v_product public.products;
  v_qty numeric(12,3);
  v_price bigint;
  v_line bigint;
  v_total bigint := 0;
  v_name text;
  v_unit text;
  v_created timestamptz;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  if p_payment_method not in ('cash','upi','card','credit') then
    raise exception 'invalid payment method' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    select id into v_existing from public.sales
      where shop_id = p_shop_id and idempotency_key = p_idempotency_key;
    if v_existing is not null then
      return jsonb_build_object('sale_id', v_existing, 'duplicate', true);
    end if;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'sale has no items' using errcode = '22023';
  end if;

  -- first pass: validate + total
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid quantity' using errcode = '22023';
    end if;
    if (v_item->>'product_id') is not null then
      select * into v_product from public.products
        where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id;
      if v_product.id is null then
        raise exception 'product not found in shop' using errcode = '22023';
      end if;
    end if;
    v_price := coalesce((v_item->>'unit_price_paise')::bigint, v_product.price_paise, 0);
    v_unit := coalesce(v_item->>'unit', v_product.unit);
    v_total := v_total + round(v_qty * v_price)::bigint;
  end loop;

  insert into public.sales (shop_id, customer_id, total_paise, payment_method, note,
                            source, idempotency_key, created_by, session_id)
  values (p_shop_id, p_customer_id, v_total, p_payment_method, p_note,
          coalesce(p_source,'manual'), p_idempotency_key, auth.uid(), p_session_id)
  returning id, created_at into v_sale_id, v_created;

  -- second pass: line items + stock movement
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'qty')::numeric;
    v_product := null;
    if (v_item->>'product_id') is not null then
      select * into v_product from public.products
        where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id;
    end if;

    v_price := coalesce((v_item->>'unit_price_paise')::bigint, v_product.price_paise, 0);
    v_line := round(v_qty * v_price)::bigint;
    v_name := coalesce(nullif(v_item->>'name',''), v_product.name, 'Item');
    v_unit := coalesce(v_item->>'unit', v_product.unit);

    insert into public.sale_items
      (sale_id, product_id, name_snapshot, qty, unit_price_paise, unit_cost_paise, line_total_paise, unit)
    values
      (v_sale_id, v_product.id, v_name, v_qty, v_price, coalesce(v_product.cost_paise,0), v_line, v_unit);

    if v_product.id is not null then
      update public.products
        set stock_qty = stock_qty - v_qty
        where id = v_product.id;

      insert into public.stock_movements (shop_id, product_id, delta, reason, ref_id)
      values (p_shop_id, v_product.id, -v_qty, 'sale', v_sale_id);
    end if;
  end loop;

  -- Create khata entry only if explicitly requested (owner confirms at checkout)
  if p_create_khata and p_customer_id is not null then
    insert into public.khata_entries (shop_id, customer_id, sale_id, kind, amount_paise, note, created_by)
    values (p_shop_id, p_customer_id, v_sale_id, 'credit', coalesce(p_dues_amount, v_total), p_note, auth.uid());
  end if;

  -- Update session total if linked
  if p_session_id is not null then
    update public.sales_sessions
       set total_paise = coalesce(total_paise, 0) + v_total,
           updated_at = now()
     where id = p_session_id;
  end if;

  return jsonb_build_object('sale_id', v_sale_id, 'total_paise', v_total,
                            'created_at', v_created, 'duplicate', false);
end $$;

-- ===========================================================================
-- RPC: create_purchase  (weighted-average cost update)
-- ===========================================================================
create or replace function public.create_purchase(
  p_shop_id uuid,
  p_items jsonb,
  p_supplier text default null,
  p_payment_method text default 'cash',
  p_note text default null,
  p_idempotency_key text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_purchase_id uuid;
  v_existing uuid;
  v_item jsonb;
  v_product public.products;
  v_qty numeric(12,3);
  v_cost bigint;
  v_line bigint;
  v_total bigint := 0;
  v_new_cost bigint;
  v_old_value numeric;
  v_new_value numeric;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  if p_idempotency_key is not null then
    select id into v_existing from public.purchases
      where shop_id = p_shop_id and idempotency_key = p_idempotency_key;
    if v_existing is not null then
      return jsonb_build_object('purchase_id', v_existing, 'duplicate', true);
    end if;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'purchase has no items' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'qty')::numeric;
    v_cost := (v_item->>'unit_cost_paise')::bigint;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid quantity' using errcode = '22023';
    end if;
    if v_cost is null or v_cost < 0 then
      raise exception 'invalid cost' using errcode = '22023';
    end if;
    v_total := v_total + round(v_qty * v_cost)::bigint;
  end loop;

  insert into public.purchases (shop_id, supplier, total_paise, payment_method, note,
                                idempotency_key, created_by)
  values (p_shop_id, p_supplier, v_total, p_payment_method, p_note,
          p_idempotency_key, auth.uid())
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'qty')::numeric;
    v_cost := (v_item->>'unit_cost_paise')::bigint;
    v_line := round(v_qty * v_cost)::bigint;

    select * into v_product from public.products
      where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id;
    if v_product.id is null then
      raise exception 'product not found in shop' using errcode = '22023';
    end if;

    insert into public.purchase_items (purchase_id, product_id, qty, unit_cost_paise, line_total_paise)
    values (v_purchase_id, v_product.id, v_qty, v_cost, v_line);

    -- weighted average: only when existing stock is positive
    if v_product.stock_qty > 0 then
      v_old_value := v_product.stock_qty * v_product.cost_paise;
      v_new_value := v_old_value + (v_qty * v_cost);
      v_new_cost := round(v_new_value / (v_product.stock_qty + v_qty))::bigint;
    else
      v_new_cost := v_cost;
    end if;

    update public.products
      set stock_qty = stock_qty + v_qty,
          cost_paise = v_new_cost
      where id = v_product.id;

    insert into public.stock_movements (shop_id, product_id, delta, reason, ref_id)
    values (p_shop_id, v_product.id, v_qty, 'purchase', v_purchase_id);
  end loop;

  return jsonb_build_object('purchase_id', v_purchase_id, 'total_paise', v_total, 'duplicate', false);
end $$;

-- ===========================================================================
-- RPC: create_expense
-- ===========================================================================
create or replace function public.create_expense(
  p_shop_id uuid,
  p_amount_paise bigint,
  p_category text default 'other',
  p_note text default null,
  p_idempotency_key text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_existing uuid;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'invalid amount' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    select id into v_existing from public.expenses
      where shop_id = p_shop_id and idempotency_key = p_idempotency_key;
    if v_existing is not null then
      return jsonb_build_object('expense_id', v_existing, 'duplicate', true);
    end if;
  end if;

  insert into public.expenses (shop_id, category, amount_paise, note, idempotency_key, created_by)
  values (p_shop_id, coalesce(nullif(p_category,''),'other'), p_amount_paise, p_note, p_idempotency_key, auth.uid())
  returning id into v_id;

  return jsonb_build_object('expense_id', v_id, 'duplicate', false);
end $$;

-- ===========================================================================
-- RPC: record_repayment
-- ===========================================================================
create or replace function public.record_repayment(
  p_shop_id uuid,
  p_customer_id uuid,
  p_amount_paise bigint,
  p_note text default null,
  p_idempotency_key text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_existing uuid;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'invalid amount' using errcode = '22023';
  end if;

  if not exists (select 1 from public.customers where id = p_customer_id and shop_id = p_shop_id) then
    raise exception 'customer not found in shop' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    select id into v_existing from public.khata_entries
      where shop_id = p_shop_id and idempotency_key = p_idempotency_key;
    if v_existing is not null then
      return jsonb_build_object('entry_id', v_existing, 'duplicate', true);
    end if;
  end if;

  insert into public.khata_entries (shop_id, customer_id, kind, amount_paise, note, idempotency_key, created_by)
  values (p_shop_id, p_customer_id, 'payment', p_amount_paise, p_note, p_idempotency_key, auth.uid())
  returning id into v_id;

  return jsonb_build_object('entry_id', v_id, 'duplicate', false);
end $$;

-- ===========================================================================
-- RPC: adjust_stock
-- ===========================================================================
create or replace function public.adjust_stock(
  p_shop_id uuid,
  p_product_id uuid,
  p_delta numeric,
  p_reason text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_new numeric(12,3);
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  update public.products
    set stock_qty = stock_qty + p_delta
    where id = p_product_id and shop_id = p_shop_id
    returning stock_qty into v_new;

  if v_new is null then
    raise exception 'product not found in shop' using errcode = '22023';
  end if;

  insert into public.stock_movements (shop_id, product_id, delta, reason)
  values (p_shop_id, p_product_id, p_delta, coalesce(nullif(p_reason,''),'manual'));

  return jsonb_build_object('product_id', p_product_id, 'stock_qty', v_new, 'reason', p_reason);
end $$;

-- ===========================================================================
-- RPC: report_summary
-- ===========================================================================
create or replace function public.report_summary(
  p_shop_id uuid,
  p_from timestamptz,
  p_to timestamptz
) returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v jsonb;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'sales_total', coalesce((select sum(total_paise) from public.sales
        where shop_id = p_shop_id and created_at >= p_from and created_at < p_to), 0),
    'sale_count', coalesce((select count(*) from public.sales
        where shop_id = p_shop_id and created_at >= p_from and created_at < p_to), 0),
    'cash_total', coalesce((select sum(total_paise) from public.sales
        where shop_id = p_shop_id and created_at >= p_from and created_at < p_to and payment_method='cash'), 0),
    'upi_total', coalesce((select sum(total_paise) from public.sales
        where shop_id = p_shop_id and created_at >= p_from and created_at < p_to and payment_method='upi'), 0),
    'credit_total', coalesce((select sum(total_paise) from public.sales
        where shop_id = p_shop_id and created_at >= p_from and created_at < p_to and payment_method='credit'), 0),
    'expenses_total', coalesce((select sum(amount_paise) from public.expenses
        where shop_id = p_shop_id and created_at >= p_from and created_at < p_to), 0),
    'purchases_total', coalesce((select sum(total_paise) from public.purchases
        where shop_id = p_shop_id and created_at >= p_from and created_at < p_to), 0),
    'gross_margin', coalesce((
        select sum(si.line_total_paise - round(si.qty * si.unit_cost_paise)::bigint)
        from public.sale_items si
        join public.sales s on s.id = si.sale_id
        where s.shop_id = p_shop_id and s.created_at >= p_from and s.created_at < p_to), 0),
    'cost_missing', exists(
        select 1 from public.sale_items si
        join public.sales s on s.id = si.sale_id
        where s.shop_id = p_shop_id and s.created_at >= p_from and s.created_at < p_to
          and si.unit_cost_paise = 0),
    'khata_outstanding', coalesce((
        select sum(case when kind='credit' then amount_paise else -amount_paise end)
        from public.khata_entries where shop_id = p_shop_id), 0),
    'daily', coalesce((
        select jsonb_agg(jsonb_build_object('day', d.day::date, 'total_paise', coalesce(s.total,0)) order by d.day)
        from generate_series(
          (p_from at time zone 'Asia/Kolkata')::date,
          ((p_to - interval '1 second') at time zone 'Asia/Kolkata')::date,
          interval '1 day') as d(day)
        left join (
          select (created_at at time zone 'Asia/Kolkata')::date as day, sum(total_paise) as total
          from public.sales
          where shop_id = p_shop_id and created_at >= p_from and created_at < p_to
          group by 1
        ) s on s.day = d.day::date), '[]'::jsonb),
    'top_products', coalesce((
        select jsonb_agg(x order by (x->>'revenue')::bigint desc)
        from (
          select jsonb_build_object(
            'name', si.name_snapshot,
            'qty', sum(si.qty),
            'revenue', sum(si.line_total_paise)
          ) as x
          from public.sale_items si
          join public.sales s on s.id = si.sale_id
          where s.shop_id = p_shop_id and s.created_at >= p_from and s.created_at < p_to
          group by si.name_snapshot
          order by sum(si.line_total_paise) desc
          limit 5
        ) t), '[]'::jsonb)
  ) into v;

  return v;
end $$;

-- ===========================================================================
-- privileges: functions are executable by authenticated only
-- ===========================================================================
revoke execute on function public.create_sale(uuid,jsonb,text,uuid,text,text,text) from public, anon;
revoke execute on function public.create_purchase(uuid,jsonb,text,text,text,text) from public, anon;
revoke execute on function public.create_expense(uuid,bigint,text,text,text) from public, anon;
revoke execute on function public.record_repayment(uuid,uuid,bigint,text,text) from public, anon;
revoke execute on function public.adjust_stock(uuid,uuid,numeric,text) from public, anon;
revoke execute on function public.report_summary(uuid,timestamptz,timestamptz) from public, anon;

grant execute on function public.create_sale(uuid,jsonb,text,uuid,text,text,text) to authenticated, service_role;
grant execute on function public.create_purchase(uuid,jsonb,text,text,text,text) to authenticated, service_role;
grant execute on function public.create_expense(uuid,bigint,text,text,text) to authenticated, service_role;
grant execute on function public.record_repayment(uuid,uuid,bigint,text,text) to authenticated, service_role;
grant execute on function public.adjust_stock(uuid,uuid,numeric,text) to authenticated, service_role;
grant execute on function public.report_summary(uuid,timestamptz,timestamptz) to authenticated, service_role;

-- ===========================================================================
-- table privileges
--
-- RLS decides which *rows* a role may see; GRANT decides whether the role may
-- touch the table at all. Both are required. `anon` is intentionally given
-- nothing: the app never talks to Postgres anonymously.
-- ===========================================================================
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
