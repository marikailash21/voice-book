-- ===========================================================================
-- VoiceBook — Never allow negative inventory
--
-- `create_sale` deducts stock directly. A concurrent sale or a manual stock
-- adjustment could otherwise push stock_qty below zero. This trigger makes
-- the database itself reject any negative stock, so the whole transaction
-- (sale, line items, stock movement) rolls back instead of corrupting stock.
--
-- Additive and idempotent.
-- ===========================================================================

create or replace function public.prevent_negative_stock()
returns trigger
language plpgsql
as $$
begin
  if new.stock_qty < 0 then
    raise exception 'insufficient stock for product %', new.id using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists products_no_negative_stock on public.products;
create trigger products_no_negative_stock
  before update of stock_qty on public.products
  for each row
  execute function public.prevent_negative_stock();
