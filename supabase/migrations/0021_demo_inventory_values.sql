-- Apply the competition demo inventory supplied by the user.
-- base_price_paise is historically named but stores rupees per base unit
-- (see 0020); runtime converts it to paise for sale calculations.
create or replace function public.apply_demo_inventory()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
begin
  update public.products
     set is_active = false
   where shop_id = v_shop;

  insert into public.products (
    shop_id, name, category, unit, price_paise, cost_paise, stock_qty,
    low_stock_qty, stock_unit, measurement_type, base_unit,
    base_price_paise, selling_mode, is_active
  )
  select v_shop, x.name, x.category, x.unit,
         round(x.price_rupees * 100)::bigint, 0, x.stock_qty, 5,
         x.stock_unit, x.measurement_type::public.measurement_type, x.base_unit,
         x.base_price_rupees, x.selling_mode::public.selling_mode, true
    from (values
      ('Bananas','Produce','pcs',6.00::numeric,120::numeric,'pcs','count','pcs',6.00::numeric,'loose'),
      ('Biscuits','Snacks','packet',10.00,60,'packet','count','pcs',null::numeric,'packaged'),
      ('Black Pepper','Spices','g',0.90,5000,'g','mass','g',0.90,'loose'),
      ('Butter','Dairy','g',0.65,2000,'g','mass','g',0.65,'loose'),
      ('Chana Dal','Pulses','g',0.11,30000,'g','mass','g',0.11,'loose'),
      ('Chilli Powder','Spices','g',0.35,12000,'g','mass','g',0.35,'loose'),
      ('Coconut Oil','Oils','ml',0.25,18000,'ml','volume','ml',0.25,'loose'),
      ('Coffee Powder','Beverages','g',0.60,10000,'g','mass','g',0.60,'loose'),
      ('Cooking Oil (Sunflower)','Oils','ml',0.19,25000,'ml','volume','ml',0.19,'loose'),
      ('Coriander Powder','Spices','g',0.30,9000,'g','mass','g',0.30,'loose'),
      ('Cumin Seeds','Spices','g',0.45,8000,'g','mass','g',0.45,'loose'),
      ('Curd','Dairy','ml',0.07,10000,'ml','volume','ml',0.07,'loose'),
      ('Eggs','Produce','pcs',7.00,120,'pcs','count','pcs',7.00,'loose'),
      ('Ghee','Dairy','g',0.70,8000,'g','mass','g',0.70,'loose'),
      ('Instant Noodles','Snacks','packet',15.00,30,'packet','count','pcs',null::numeric,'packaged'),
      ('Lemons','Produce','pcs',5.00,100,'pcs','count','pcs',5.00,'loose'),
      ('Maida','Grains','g',0.05,20000,'g','mass','g',0.05,'loose'),
      ('Masoor Dal','Pulses','g',0.10,20000,'g','mass','g',0.10,'loose'),
      ('Milk','Dairy','ml',0.06,20000,'ml','volume','ml',0.06,'loose'),
      ('Moong Dal','Pulses','g',0.14,30000,'g','mass','g',0.14,'loose'),
      ('Poha / Flattened Rice','Grains','g',0.08,15000,'g','mass','g',0.08,'loose'),
      ('Ponni Rice','Grains','g',0.065,50000,'g','mass','g',0.065,'loose'),
      ('Rava / Sooji','Grains','g',0.06,25000,'g','mass','g',0.06,'loose'),
      ('Soap Bars','Household','pcs',25.00,35,'pcs','count','pcs',25.00,'loose'),
      ('Toor Dal','Pulses','g',0.16,45000,'g','mass','g',0.16,'loose'),
      ('Turmeric Powder','Spices','g',0.20,10000,'g','mass','g',0.20,'loose'),
      ('Urad Dal','Pulses','g',0.15,25000,'g','mass','g',0.15,'loose'),
      ('Vermicelli','Snacks','packet',25.00,16,'packet','count','pcs',null::numeric,'packaged'),
      ('Wheat','Grains','g',0.045,30000,'g','mass','g',0.045,'loose'),
      ('Wheat Flour (Atta)','Grains','g',0.05,25000,'g','mass','g',0.05,'loose')
    ) as x(name,category,unit,price_rupees,stock_qty,stock_unit,measurement_type,base_unit,base_price_rupees,selling_mode)
  on conflict (shop_id, name) do update set
    category = excluded.category,
    unit = excluded.unit,
    price_paise = excluded.price_paise,
    stock_qty = excluded.stock_qty,
    stock_unit = excluded.stock_unit,
    measurement_type = excluded.measurement_type,
    base_unit = excluded.base_unit,
    base_price_paise = excluded.base_price_paise,
    selling_mode = excluded.selling_mode,
    is_active = true;

  update public.product_package_variants
     set is_active = false
   where shop_id = v_shop;
end;
$$;

revoke all on function public.apply_demo_inventory() from public, anon, authenticated;
grant execute on function public.apply_demo_inventory() to service_role;

select public.apply_demo_inventory();
