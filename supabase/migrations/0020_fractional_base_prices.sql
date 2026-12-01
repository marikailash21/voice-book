-- ===========================================================================
-- VoiceBook — Allow fractional base prices in RUPEES per base unit
--
-- Changes base_price_paise from bigint (integer paise) to numeric(12,4)
-- (decimal rupees). Existing integer values convert exactly (620 → 620.0000).
-- They are NOT silently reinterpreted as rupees. A separate UPDATE statement
-- (not part of this migration) overwrites eligible products with authoritative
-- rupee values.
--
-- Replaces create_sale with a numeric-safe version that:
--   * Accepts unit_price_paise as numeric (fractional paise preserved)
--   * Computes line_total_paise from exact numeric price × qty
--   * Rounds only the final line total to integer paise
--   * Stores rounded per-unit price in unit_price_paise (bigint) for audit only
--   * The rounded audit value is NEVER used for line total calculation
--   * SECURITY: saveSale (server action) computes unit_price_paise from
--     base_price_paise before sending to this RPC. Client-provided prices
--     are accepted only as a fallback for legacy products without base pricing.
-- ===========================================================================

-- Step 1: Alter column type
alter table public.products
  alter column base_price_paise type numeric(12,4)
  using base_price_paise::numeric;

comment on column public.products.base_price_paise is
  'Primary price per base unit in RUPEES (g for mass, ml for volume, pcs for count).
   Column name retained for compatibility; value is now in rupees, not paise.
   Numeric(12,4) preserves fractional values exactly.';

-- Step 2: Replace create_sale function (numeric-safe, atomic transaction)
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
  v_price numeric(12,4);          -- Changed from bigint to numeric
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

  -- First pass: validate, lock products, total the bill using exact numeric price
  -- v_price comes from saveSale (server-computed from base_price_paise).
  -- Falls back to product.price_paise for legacy products without base pricing.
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

    -- Exact numeric price from server-computed unit_price_paise.
    -- Falls back to product.price_paise for legacy products.
    v_price := coalesce((v_item->>'unit_price_paise')::numeric, v_product.price_paise::numeric, 0);
    v_total := v_total + round(v_qty * v_price)::bigint;
  end loop;

  insert into public.sales (shop_id, customer_id, total_paise, payment_method, note,
                            source, idempotency_key, created_by, session_id)
  values (p_shop_id, p_customer_id, v_total, p_payment_method, p_note,
          coalesce(p_source,'manual'), p_idempotency_key, auth.uid(), p_session_id)
  returning id, created_at into v_sale_id, v_created;

  -- Second pass: line items + stock movement (all within same transaction)
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'qty')::numeric;
    v_product := null;
    if (v_item->>'product_id') is not null then
      select * into v_product from public.products
        where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id
        for update;
    end if;

    -- Exact numeric price for line total calculation
    v_price := coalesce((v_item->>'unit_price_paise')::numeric, v_product.price_paise::numeric, 0);
    v_line := round(v_qty * v_price)::bigint;
    v_name := coalesce(nullif(v_item->>'name',''), v_product.name, 'Item');
    v_unit := coalesce(v_item->>'unit', v_product.unit);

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
      if v_product.stock_qty < v_stock_qty then
        raise exception 'insufficient stock for product %', v_product.id
          using errcode = '22023';
      end if;
    end if;

    insert into public.sale_items
      (sale_id, product_id, name_snapshot, qty, unit_price_paise, unit_cost_paise, line_total_paise, unit)
    values
      (v_sale_id, v_product.id, v_name, v_qty,
       round(v_price)::bigint,           -- Rounded audit value only (bigint for historical compat)
       coalesce(v_product.cost_paise,0),
       v_line,                            -- Line total from EXACT numeric price, NOT from rounded audit value
       v_unit);

    if v_product.id is not null then
      update public.products
        set stock_qty = stock_qty - v_stock_qty
        where id = v_product.id;

      insert into public.stock_movements (shop_id, product_id, delta, reason, ref_id, unit)
      values (p_shop_id, v_product.id, -v_stock_qty, 'sale', v_sale_id, v_stock_unit);
    end if;
  end loop;

  if p_create_khata and p_customer_id is not null then
    insert into public.khata_entries (shop_id, customer_id, sale_id, kind, amount_paise, note, created_by)
    values (p_shop_id, p_customer_id, v_sale_id, 'credit', coalesce(p_dues_amount, v_total), p_note, auth.uid());
  end if;

  if p_session_id is not null then
    update public.sales_sessions
       set total_paise = coalesce(total_paise, 0) + v_total,
           updated_at = now()
     where id = p_session_id;
  end if;

  return jsonb_build_object('sale_id', v_sale_id, 'total_paise', v_total,
                            'created_at', v_created, 'duplicate', false);
end $$;
