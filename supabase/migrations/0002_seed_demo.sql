-- ===========================================================================
-- VoiceBook — demo shop + reset_demo()
-- The demo shop lives in the same database as real shops but is isolated by
-- RLS: it has no owner and no shop_members rows, so no authenticated user can
-- read it directly. Only the server (service role) touches it.
-- ===========================================================================

create or replace function public.reset_demo()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_names text[][] := array[
    ['Ponni Rice','பொன்னி அரிசி','kg','6200','5200','120'],
    ['Toor Dal','துவரம் பருப்பு','kg','14000','12000','45'],
    ['Urad Dal','உளுந்து','kg','15000','13000','25'],
    ['Chana Dal','கடலை பருப்பு','kg','11000','9500','30'],
    ['Sugar','சர்க்கரை','kg','4800','4200','60'],
    ['Salt','உப்பு','kg','2500','2000','40'],
    ['Chilli Powder','மிளகாய் தூள்','kg','32000','28000','12'],
    ['Turmeric Powder','மஞ்சள் தூள்','kg','28000','24000','10'],
    ['Coriander Powder','கொத்தமல்லி தூள்','kg','24000','20000','9'],
    ['Sambar Powder','சாம்பார் பொடி','kg','36000','31000','8'],
    ['Rasam Powder','ரசம் பொடி','kg','34000','29000','7'],
    ['Coconut Oil','தேங்காய் எண்ணெய்','litre','21000','18000','18'],
    ['Sunflower Oil','சூரியகாந்தி எண்ணெய்','litre','16500','14500','22'],
    ['Sesame Oil','நல்லெண்ணெய்','litre','28000','24000','10'],
    ['Milk','பால்','litre','6000','5000','15'],
    ['Curd','தயிர்','litre','7000','5800','10'],
    ['Butter','வெண்ணெய்','packet','5800','5000','20'],
    ['Rava','ரவை','kg','5500','4600','25'],
    ['Maida','மைதா','kg','5000','4200','20'],
    ['Poha','அவல்','kg','6000','5000','15'],
    ['Idiyappam','இடியாப்பம்','packet','4500','3800','18'],
    ['Vermicelli','சேமியா','packet','4000','3300','16'],
    ['Tea Powder','தேநீர் தூள்','packet','14000','12000','14'],
    ['Coffee Powder','காபி தூள்','packet','22000','19000','9'],
    ['Biscuits','பிஸ்கட்','packet','2000','1600','60'],
    ['Soap','சோப்பு','pcs','4500','3800','35'],
    ['Detergent Powder','சாம்பல் தூள்','kg','11000','9500','20'],
    ['Toothpaste','பற்பசை','pcs','9500','8000','22'],
    ['Banana','வாழைப்பழம்','dozen','6000','4800','14'],
    ['Eggs','முட்டை','pcs','700','550','90']
  ];
  v_cust text[][] := array[
    ['Murugesan','முருகேசன்','9000000001'],
    ['Lakshmi','லட்சுமி','9000000002'],
    ['Selvam','செல்வம்','9000000003'],
    ['Kavitha','கவிதா','9000000004'],
    ['Raman','ராமன்','9000000005'],
    ['Parvathi','பார்வதி','9000000006']
  ];
  v_pids uuid[] := '{}';
  v_cids uuid[] := '{}';
  v_pid uuid;
  v_cid uuid;
  v_price bigint;
  v_cost bigint;
  v_i int;
  v_j int;
  v_k int;
  v_d int;
  v_count int;
  v_sale uuid;
  v_sale_total bigint;
  v_qty numeric;
  v_line bigint;
  v_method text;
  v_ts timestamptz;
  v_customer uuid;
  v_total_sales int := 0;
  v_supplier text;
begin
  delete from public.shops where id = v_shop;

  insert into public.shops (id, owner_id, name, name_ta, address, is_demo)
  values (v_shop, null, 'Sri Murugan Stores', 'ஸ்ரீ முருகன் கடை',
          '12, Netaji Road, Madurai 625001', true);

  for v_i in 1 .. array_length(v_names, 1) loop
    insert into public.products (shop_id, name, name_ta, unit, price_paise, cost_paise, stock_qty, low_stock_qty)
    values (v_shop, v_names[v_i][1], v_names[v_i][2], v_names[v_i][3],
            v_names[v_i][4]::bigint, v_names[v_i][5]::bigint,
            v_names[v_i][6]::numeric, 8)
    returning id into v_pid;
    v_pids := array_append(v_pids, v_pid);
  end loop;

  update public.products set category = 'Grains' where shop_id = v_shop and name in ('Ponni Rice','Rava','Maida','Poha','Idiyappam','Vermicelli');
  update public.products set category = 'Pulses' where shop_id = v_shop and name in ('Toor Dal','Urad Dal','Chana Dal');
  update public.products set category = 'Spices' where shop_id = v_shop and name in ('Chilli Powder','Turmeric Powder','Coriander Powder','Sambar Powder','Rasam Powder');
  update public.products set category = 'Oils' where shop_id = v_shop and name in ('Coconut Oil','Sunflower Oil','Sesame Oil');
  update public.products set category = 'Dairy' where shop_id = v_shop and name in ('Milk','Curd','Butter');
  update public.products set category = 'Beverages' where shop_id = v_shop and name in ('Tea Powder','Coffee Powder');
  update public.products set category = 'Household' where shop_id = v_shop and name in ('Soap','Detergent Powder','Toothpaste');
  update public.products set category = 'Snacks' where shop_id = v_shop and name in ('Biscuits','Banana','Eggs');
  update public.products set category = 'Essentials' where shop_id = v_shop and name in ('Sugar','Salt');
  update public.products set expiry_date = current_date + 2 where shop_id = v_shop and name in ('Milk','Curd');
  update public.products set expiry_date = current_date + 6 where shop_id = v_shop and name in ('Butter','Banana');

  for v_i in 1 .. array_length(v_cust, 1) loop
    insert into public.customers (shop_id, name, phone)
    values (v_shop, v_cust[v_i][1], v_cust[v_i][3])
    returning id into v_cid;
    v_cids := array_append(v_cids, v_cid);
  end loop;

  -- 60 days of sales
  for v_d in 0 .. 59 loop
    v_count := 3 + floor(random() * 5)::int;
    for v_j in 1 .. v_count loop
      v_ts := ((current_date - v_d)::timestamp + interval '8 hours'
               + (random() * interval '11 hours')) at time zone 'Asia/Kolkata';

      v_method := case
        when random() < 0.55 then 'cash'
        when random() < 0.85 then 'upi'
        else 'credit'
      end;
      v_customer := case when v_method = 'credit'
                         then v_cids[1 + floor(random() * array_length(v_cids,1))::int]
                         else null end;

      insert into public.sales (shop_id, customer_id, total_paise, payment_method, source, created_at)
      values (v_shop, v_customer, 0, v_method, 'demo', v_ts)
      returning id into v_sale;

      v_sale_total := 0;
      for v_k in 1 .. (1 + floor(random() * 3)::int) loop
        v_i := 1 + floor(random() * array_length(v_pids,1))::int;
        select p.price_paise, p.cost_paise into v_price, v_cost
          from public.products p where p.id = v_pids[v_i];
        v_qty := round((0.25 + random() * 2)::numeric, 2);
        v_line := round(v_qty * v_price)::bigint;
        v_sale_total := v_sale_total + v_line;

        insert into public.sale_items
          (sale_id, product_id, name_snapshot, qty, unit_price_paise, unit_cost_paise, line_total_paise)
        select v_sale, p.id, p.name, v_qty, v_price, v_cost, v_line
          from public.products p where p.id = v_pids[v_i];
      end loop;

      update public.sales set total_paise = v_sale_total where id = v_sale;
      v_total_sales := v_total_sales + 1;

      if v_method = 'credit' then
        insert into public.khata_entries (shop_id, customer_id, sale_id, kind, amount_paise, created_at)
        values (v_shop, v_customer, v_sale, 'credit', v_sale_total, v_ts);
      end if;
    end loop;
  end loop;

  -- repayments: most khata customers pay part of what they owe
  for v_i in 1 .. array_length(v_cids, 1) loop
    if random() < 0.75 then
      insert into public.khata_entries (shop_id, customer_id, kind, amount_paise, note, created_at)
      select v_shop, v_cids[v_i], 'payment',
             greatest(1000::bigint, round(sum(case when kind='credit' then amount_paise else 0 end) * 0.4)::bigint),
             'Part payment', now() - (floor(random()*20) || ' days')::interval
        from public.khata_entries
       where shop_id = v_shop and customer_id = v_cids[v_i]
      having sum(case when kind='credit' then amount_paise else 0 end) > 0;
    end if;
  end loop;

  -- purchase history (reports only; seed stock is set above)
  for v_d in 0 .. 59 loop
    if v_d % 3 = 0 then
      v_supplier := (array['Ganesh Wholesale','Meenakshi Traders','Pandian Distributors'])[1 + floor(random()*3)::int];
      insert into public.purchases (shop_id, supplier, total_paise, payment_method, note, created_at)
      values (v_shop, v_supplier, 0, 'cash', 'Restock',
              ((current_date - v_d)::timestamp + interval '7 hours') at time zone 'Asia/Kolkata')
      returning id into v_sale;

      v_sale_total := 0;
      for v_j in 1 .. 3 loop
        v_i := 1 + floor(random() * array_length(v_pids,1))::int;
        select p.cost_paise into v_cost from public.products p where p.id = v_pids[v_i];
        v_qty := 5 + floor(random() * 20)::int;
        v_line := round(v_qty * v_cost)::bigint;
        v_sale_total := v_sale_total + v_line;
        insert into public.purchase_items (purchase_id, product_id, qty, unit_cost_paise, line_total_paise)
        values (v_sale, v_pids[v_i], v_qty, v_cost, v_line);
      end loop;
      update public.purchases set total_paise = v_sale_total where id = v_sale;
    end if;
  end loop;

  -- expenses
  for v_d in 0 .. 59 loop
    if v_d % 5 = 0 then
      insert into public.expenses (shop_id, category, amount_paise, note, created_at)
      values (v_shop, 'rent', 1500000, 'Shop rent',
              ((current_date - v_d)::timestamp + interval '10 hours') at time zone 'Asia/Kolkata');
    end if;
    if v_d % 7 = 2 then
      insert into public.expenses (shop_id, category, amount_paise, note, created_at)
      values (v_shop, 'electricity', 180000 + floor(random()*60000)::bigint, 'EB bill',
              ((current_date - v_d)::timestamp + interval '11 hours') at time zone 'Asia/Kolkata');
    end if;
    if v_d % 4 = 1 then
      insert into public.expenses (shop_id, category, amount_paise, note, created_at)
      values (v_shop, 'transport', 25000 + floor(random()*20000)::bigint, 'Goods transport',
              ((current_date - v_d)::timestamp + interval '16 hours') at time zone 'Asia/Kolkata');
    end if;
  end loop;

  return jsonb_build_object(
    'shop_id', v_shop,
    'products', array_length(v_pids, 1),
    'customers', array_length(v_cids, 1),
    'sales', v_total_sales
  );
end $$;

revoke execute on function public.reset_demo() from public, anon, authenticated;
grant execute on function public.reset_demo() to service_role;

select public.reset_demo();
