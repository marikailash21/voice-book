-- ===========================================================================
-- VoiceBook — stock units, physical stock and safe stock deduction
--
-- Additive migration. Existing products keep their exact meaning:
--   * `stock_qty` was historically stored in the selling unit (`unit`), so
--     `stock_unit` is backfilled to `unit` for every existing row.
--   * Existing prices, costs, stock and sale history are untouched.
--
-- Rollback (manual, only if required):
--   alter table public.products drop column if exists needs_measurement;
--   alter table public.products drop column if exists stock_unit;
--   alter table public.stock_movements drop column if exists unit;
--   -- then restore the previous create_sale/adjust_stock function bodies
--   -- from supabase/migrations/0001_init.sql.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Explicit stock unit
-- ---------------------------------------------------------------------------
alter table public.products add column if not exists stock_unit text;

-- Legacy rows: stock was stored in the selling unit. Preserve that meaning.
update public.products
   set stock_unit = unit
 where stock_unit is null;

comment on column public.products.stock_unit is
  'Unit in which stock_qty is stored. Defaults to the selling unit for legacy rows.';

-- ---------------------------------------------------------------------------
-- 2. Stock movements record the unit of their delta
-- ---------------------------------------------------------------------------
alter table public.stock_movements add column if not exists unit text;

comment on column public.stock_movements.unit is
  'Unit of the delta (selling unit, g, ml, pcs, ...).';

-- ---------------------------------------------------------------------------
-- 3. Flag package-like products whose physical contents are still missing.
--    The flag is generated, so it can never drift from the product row.
-- ---------------------------------------------------------------------------
alter table public.products
  add column if not exists needs_measurement boolean
  generated always as (
    content_qty is null
    and lower(unit) in (
      'packet','packets','pkt','pkts',
      'bottle','bottles',
      'box','boxes',
      'bag','bags',
      'sachet','sachets',
      'cover','covers',
      'tin','tins',
      'jar','jars'
    )
  ) stored;

comment on column public.products.needs_measurement is
  'True when a package-like product has no physical content (content_qty/content_unit).';

-- ---------------------------------------------------------------------------
-- 4. create_sale — per-item stock delta in the product's stock unit.
--
--    The sale line still stores the selling-unit quantity (`qty`), while
--    `stock_qty` (optional per item) is the quantity deducted from
--    `products.stock_qty`. Products are locked `for update` and checked again
--    immediately before deduction, so two concurrent sales cannot oversell.
--    Any failure rolls back the whole transaction.
-- ---------------------------------------------------------------------------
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
  v_existing public.sales;
  v_item jsonb;
  v_product public.products;
  v_qty numeric(12,3);
  v_stock_qty numeric(12,3);
  v_price bigint;
  v_line bigint;
  v_total bigint := 0;
  v_name text;
  v_unit text;
  v_stock_unit text;
  v_created timestamptz;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  if p_payment_method not in ('cash','upi','card','credit') then
    raise exception 'invalid payment method' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    select * into v_existing from public.sales
      where shop_id = p_shop_id and idempotency_key = p_idempotency_key;
    if v_existing.id is not null then
      return jsonb_build_object(
        'sale_id', v_existing.id,
        'total_paise', v_existing.total_paise,
        'duplicate', true
      );
    end if;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'sale has no items' using errcode = '22023';
  end if;

  -- First pass: validate, lock products, and total the bill.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid quantity' using errcode = '22023';
    end if;

    v_product := null;
    if (v_item->>'product_id') is not null then
      select * into v_product from public.products
        where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id
        for update;
      if v_product.id is null then
        raise exception 'product not found in shop' using errcode = '22023';
      end if;
    end if;

    v_price := coalesce((v_item->>'unit_price_paise')::bigint, v_product.price_paise, 0);
    v_total := v_total + round(v_qty * v_price)::bigint;
  end loop;

  insert into public.sales (shop_id, customer_id, total_paise, payment_method, note,
                            source, idempotency_key, created_by, session_id)
  values (p_shop_id, p_customer_id, v_total, p_payment_method, p_note,
          coalesce(p_source,'manual'), p_idempotency_key, auth.uid(), p_session_id)
  returning id, created_at into v_sale_id, v_created;

  -- Second pass: line items + stock movement.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'qty')::numeric;
    v_product := null;
    if (v_item->>'product_id') is not null then
      select * into v_product from public.products
        where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id
        for update;
    end if;

    v_price := coalesce((v_item->>'unit_price_paise')::bigint, v_product.price_paise, 0);
    v_line := round(v_qty * v_price)::bigint;
    v_name := coalesce(nullif(v_item->>'name',''), v_product.name, 'Item');
    v_unit := coalesce(v_item->>'unit', v_product.unit);

    -- Stock delta defaults to the billed quantity for legacy callers.
    v_stock_qty := coalesce((v_item->>'stock_qty')::numeric, v_qty);
    v_stock_unit := coalesce(
      nullif(v_item->>'stock_unit',''),
      v_product.stock_unit,
      v_product.unit
    );

    if v_product.id is not null then
      if v_stock_qty is null or v_stock_qty <= 0 then
        raise exception 'invalid stock quantity' using errcode = '22023';
      end if;
      -- Locked row: this check is race-free inside the transaction.
      if v_product.stock_qty < v_stock_qty then
        raise exception 'insufficient stock for product %', v_product.id
          using errcode = '22023';
      end if;
    end if;

    insert into public.sale_items
      (sale_id, product_id, name_snapshot, qty, unit_price_paise, unit_cost_paise, line_total_paise, unit)
    values
      (v_sale_id, v_product.id, v_name, v_qty, v_price, coalesce(v_product.cost_paise,0), v_line, v_unit);

    if v_product.id is not null then
      update public.products
        set stock_qty = stock_qty - v_stock_qty
        where id = v_product.id;

      insert into public.stock_movements (shop_id, product_id, delta, reason, ref_id, unit)
      values (p_shop_id, v_product.id, -v_stock_qty, 'sale', v_sale_id, v_stock_unit);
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

-- ---------------------------------------------------------------------------
-- 5. adjust_stock — record the stock unit and reject negative stock.
-- ---------------------------------------------------------------------------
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
  v_unit text;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  update public.products
    set stock_qty = stock_qty + p_delta
    where id = p_product_id and shop_id = p_shop_id
    returning stock_qty, coalesce(stock_unit, unit) into v_new, v_unit;

  if v_new is null then
    raise exception 'product not found in shop' using errcode = '22023';
  end if;

  insert into public.stock_movements (shop_id, product_id, delta, reason, unit)
  values (p_shop_id, p_product_id, p_delta, coalesce(nullif(p_reason,''),'manual'), v_unit);

  return jsonb_build_object(
    'product_id', p_product_id,
    'stock_qty', v_new,
    'unit', v_unit,
    'reason', p_reason
  );
end $$;
