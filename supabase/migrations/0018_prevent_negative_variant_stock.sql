-- ===========================================================================
-- VoiceBook — Prevent negative package variant stock + row locking
--
-- 1. Add CHECK constraint so product_package_variants.stock_qty can never
--    be set below zero at the database level.
-- 2. Add a row-level trigger (same pattern as migration 0008 for products)
--    that raises an exception on any update that would make stock_qty < 0.
-- 3. Update create_sale RPC: lock variant rows with SELECT ... FOR UPDATE so
--    concurrent sales cannot both consume the same available stock.
--
-- Additive and idempotent. Does not modify previously applied migrations.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. CHECK constraint on package variant stock
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_package_variants_stock_qty_non_negative'
      and conrelid = 'public.product_package_variants'::regclass
  ) then
    alter table public.product_package_variants
      add constraint product_package_variants_stock_qty_non_negative
      check (stock_qty >= 0);
  end if;
end $$;

comment on constraint product_package_variants_stock_qty_non_negative on public.product_package_variants is
  'Prevents negative package variant stock at the database level.';

-- ---------------------------------------------------------------------------
-- 2. Trigger to reject negative variant stock on update
-- ---------------------------------------------------------------------------
create or replace function public.prevent_negative_variant_stock()
returns trigger
language plpgsql
as $$
begin
  if new.stock_qty < 0 then
    raise exception 'insufficient stock for package variant %', new.id using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists product_package_variants_no_negative_stock on public.product_package_variants;
create trigger product_package_variants_no_negative_stock
  before update of stock_qty on public.product_package_variants
  for each row
  execute function public.prevent_negative_variant_stock();

-- ---------------------------------------------------------------------------
-- 3. Update create_sale RPC: lock variant rows with SELECT ... FOR UPDATE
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
  v_existing uuid;
  v_item jsonb;
  v_product public.products;
  v_variant public.product_package_variants;
  v_qty numeric(12,3);
  v_price bigint;
  v_line bigint;
  v_total bigint := 0;
  v_name text;
  v_unit text;
  v_created timestamptz;
  v_variant_id uuid;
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

  -- First pass: validate + total. Lock product and variant rows for update
  -- to prevent concurrent overselling.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid quantity' using errcode = '22023';
    end if;

    -- Validate variant if provided (LOCKED with FOR UPDATE)
    v_variant_id := null;
    if (v_item->>'variant_id') is not null then
      v_variant_id := (v_item->>'variant_id')::uuid;
      select * into v_variant from public.product_package_variants
        where id = v_variant_id and shop_id = p_shop_id
        for update;
      if v_variant.id is null then
        raise exception 'package variant not found in shop' using errcode = '22023';
      end if;
      if not v_variant.is_active then
        raise exception 'package variant is not active' using errcode = '22023';
      end if;
      -- Validate sufficient variant stock
      if (v_variant.stock_qty::numeric < v_qty) then
        raise exception 'insufficient variant stock' using errcode = '22023';
      end if;
    end if;

    -- Validate product
    if (v_item->>'product_id') is not null then
      select * into v_product from public.products
        where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id
        for update;
      if v_product.id is null then
        raise exception 'product not found in shop' using errcode = '22023';
      end if;
      -- If variant provided, validate it belongs to this product
      if v_variant_id is not null and v_variant.product_id <> v_product.id then
        raise exception 'package variant does not belong to product' using errcode = '22023';
      end if;
      -- For loose sales without variant, check main stock
      if v_variant_id is null then
        if (v_product.stock_qty::numeric < v_qty) then
          raise exception 'insufficient stock' using errcode = '22023';
        end if;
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

  -- Second pass: line items + variant-aware stock deduction
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::numeric;
    v_product := null;
    v_variant := null;
    v_variant_id := null;

    if (v_item->>'product_id') is not null then
      select * into v_product from public.products
        where id = (v_item->>'product_id')::uuid and shop_id = p_shop_id;
    end if;

    if (v_item->>'variant_id') is not null then
      v_variant_id := (v_item->>'variant_id')::uuid;
      select * into v_variant from public.product_package_variants
        where id = v_variant_id and shop_id = p_shop_id;
    end if;

    v_price := coalesce((v_item->>'unit_price_paise')::bigint, coalesce(v_product.price_paise, v_variant.price_paise, 0));
    v_line := round(v_qty * v_price)::bigint;
    v_name := coalesce(nullif(v_item->>'name',''), v_product.name, v_variant.package_name, 'Item');
    v_unit := coalesce(v_item->>'unit', v_product.unit, v_variant.content_unit);

    insert into public.sale_items
      (sale_id, product_id, variant_id, variant_content_qty, variant_content_unit,
       name_snapshot, qty, unit_price_paise, unit_cost_paise, line_total_paise, unit)
    values
      (v_sale_id, v_product.id, v_variant_id,
       (v_item->>'variant_content_qty')::numeric,
       v_item->>'variant_content_unit',
       v_name, v_qty, v_price, coalesce(v_product.cost_paise,0), v_line, v_unit);

    -- Variant-aware stock deduction
    if v_variant_id is not null then
      -- Deduct from the selected variant's packet stock only
      update public.product_package_variants
        set stock_qty = stock_qty - v_qty
        where id = v_variant_id and shop_id = p_shop_id;

      insert into public.stock_movements (shop_id, product_id, delta, reason, ref_id)
      values (p_shop_id, v_product.id, -v_qty, 'sale_variant', v_sale_id);
    else
      -- Loose sale: deduct from main product stock
      if v_product.id is not null then
        update public.products
          set stock_qty = stock_qty - v_qty
          where id = v_product.id;

        insert into public.stock_movements (shop_id, product_id, delta, reason, ref_id)
        values (p_shop_id, v_product.id, -v_qty, 'sale', v_sale_id);
      end if;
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
