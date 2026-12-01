-- ===========================================================================
-- VoiceBook — Kirana shop demo catalogue
--
-- Replaces the existing demo product catalogue with a complete Indian provision
-- shop inventory (~30 products) scoped to the designated demo shop only.
-- Idempotent: running again will not create duplicates (upsert by shop_id + name).
--
-- Safe: only deactivates products belonging to the designated demo shop.
-- Does not touch real shops, real customers, real sales, or historical data.
-- ===========================================================================

DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  -- Deactivate existing demo products for this shop only (preserve history)
  UPDATE public.products
     SET is_active = false,
         selling_mode = NULL,
         base_price_paise = NULL,
         base_unit = NULL,
         content_qty = NULL,
         content_unit = NULL,
         stock_unit = NULL,
         measurement_type = NULL
   WHERE shop_id = v_shop;
END $$;

-- ---------------------------------------------------------------------------
-- A. Rice, grains and flour
-- ---------------------------------------------------------------------------

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Ponni Rice', 'பொன்னி அரிசி', 'Grains', 'kg', 6200, 5200, 50, 5, 'kg', 'mass', 'g', 620, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Wheat', 'கோதுமை', 'Grains', 'kg', 3400, 2900, 30, 5, 'kg', 'mass', 'g', 340, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Wheat Flour (Atta)', 'அட்டை மாவு', 'Grains', 'kg', 4200, 3500, 25, 5, 'kg', 'mass', 'g', 420, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Maida', 'மைதா', 'Grains', 'kg', 5000, 4200, 20, 5, 'kg', 'mass', 'g', 500, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Rava / Sooji', 'ரவை', 'Grains', 'kg', 5500, 4600, 25, 5, 'kg', 'mass', 'g', 550, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Poha / Flattened Rice', 'அவல்', 'Grains', 'kg', 6000, 5000, 15, 5, 'kg', 'mass', 'g', 600, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

-- ---------------------------------------------------------------------------
-- B. Pulses and lentils
-- ---------------------------------------------------------------------------

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Toor Dal', 'துவரம் பருப்பு', 'Pulses', 'kg', 14000, 12000, 45, 5, 'kg', 'mass', 'g', 1400, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Urad Dal', 'உளுந்து', 'Pulses', 'kg', 15000, 13000, 25, 5, 'kg', 'mass', 'g', 1500, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Moong Dal', 'பச்சர பருப்பு', 'Pulses', 'kg', 12000, 10000, 30, 5, 'kg', 'mass', 'g', 1200, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Chana Dal', 'கடலை பருப்பு', 'Pulses', 'kg', 11000, 9500, 30, 5, 'kg', 'mass', 'g', 1100, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Masoor Dal', 'செம்புவரட்டி பருப்பு', 'Pulses', 'kg', 9500, 8000, 20, 5, 'kg', 'mass', 'g', 950, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

-- ---------------------------------------------------------------------------
-- C. Spices and powders
-- ---------------------------------------------------------------------------

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Turmeric Powder', 'மஞ்சள் தூள்', 'Spices', 'kg', 28000, 24000, 10, 3, 'kg', 'mass', 'g', 280, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Chilli Powder', 'மிளகாய் தூள்', 'Spices', 'kg', 32000, 28000, 12, 3, 'kg', 'mass', 'g', 320, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Coriander Powder', 'கொத்தமல்லி தூள்', 'Spices', 'kg', 24000, 20000, 9, 3, 'kg', 'mass', 'g', 240, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Black Pepper', 'மிளகு', 'Spices', 'kg', 45000, 40000, 5, 2, 'kg', 'mass', 'g', 450, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Cumin Seeds', 'ஜீரகம்', 'Spices', 'kg', 38000, 33000, 8, 3, 'kg', 'mass', 'g', 380, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

-- ---------------------------------------------------------------------------
-- D. Dairy, milk and liquids
-- ---------------------------------------------------------------------------

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Milk', 'பால்', 'Dairy', 'litre', 6000, 5000, 20, 3, 'litre', 'volume', 'ml', 6, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Curd', 'தயிர்', 'Dairy', 'litre', 7000, 5800, 10, 3, 'litre', 'volume', 'ml', 7, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Cooking Oil (Sunflower)', 'சூரியகாந்தி எண்ணெய்', 'Oils', 'litre', 16500, 14500, 25, 3, 'litre', 'volume', 'ml', 165, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Coconut Oil', 'தேங்காய் எண்ணெய்', 'Oils', 'litre', 21000, 18000, 18, 3, 'litre', 'volume', 'ml', 210, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Ghee', 'நெய்', 'Dairy', 'kg', 55000, 50000, 8, 2, 'kg', 'mass', 'g', 550, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Butter', 'வெண்ணெய்', 'Dairy', 'pcs', 5800, 5000, 20, 5, 'pcs', 'count', 'pcs', 5800, 'packaged', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

-- ---------------------------------------------------------------------------
-- E. Count-based products
-- ---------------------------------------------------------------------------

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Eggs', 'முட்டை', 'Count', 'pcs', 700, 550, 120, 12, 'pcs', 'count', 'pcs', 700, 'loose', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Bananas', 'வாழைப்பழம்', 'Count', 'pcs', 500, 400, 120, 12, 'pcs', 'count', 'pcs', 500, 'loose', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Lemons', 'எலுமிச்சைப் பழம்', 'Count', 'pcs', 300, 200, 100, 20, 'pcs', 'count', 'pcs', 300, 'loose', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Soap Bars', 'சோப்பு', 'Household', 'pcs', 4500, 3800, 35, 5, 'pcs', 'count', 'pcs', 4500, 'loose', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

-- ---------------------------------------------------------------------------
-- F. Packaged grocery products
-- ---------------------------------------------------------------------------

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Biscuits', 'பிஸ்கட்', 'Snacks', 'packet', 2000, 1600, 60, 10, 'packet', 'count', 'packet', 2000, 'packaged', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Vermicelli', 'சேமியா', 'Grains', 'packet', 4000, 3300, 16, 5, 'packet', 'count', 'packet', 4000, 'packaged', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Instant Noodles', 'இன்ஸ்டன் நூடல்ஸ்', 'Snacks', 'packet', 2500, 2000, 30, 5, 'packet', 'count', 'packet', 2500, 'packaged', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

DO $$
DECLARE v_shop uuid := '11111111-1111-4111-8111-111111111111';
BEGIN
  INSERT INTO public.products (shop_id, name, name_ta, category, unit, price_paise, cost_paise, stock_qty, low_stock_qty, stock_unit, measurement_type, base_unit, base_price_paise, selling_mode, is_active)
  VALUES (v_shop, 'Coffee Powder', 'காப்பு தூள்', 'Beverages', 'kg', 22000, 19000, 10, 5, 'kg', 'mass', 'g', 220, 'both', true)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    name_ta = EXCLUDED.name_ta, category = EXCLUDED.category, unit = EXCLUDED.unit,
    price_paise = EXCLUDED.price_paise, cost_paise = EXCLUDED.cost_paise,
    stock_qty = EXCLUDED.stock_qty, low_stock_qty = EXCLUDED.low_stock_qty,
    stock_unit = EXCLUDED.stock_unit, measurement_type = EXCLUDED.measurement_type,
    base_unit = EXCLUDED.base_unit, base_price_paise = EXCLUDED.base_price_paise,
    selling_mode = EXCLUDED.selling_mode, is_active = true;
END $$;

-- ===========================================================================
-- Package variants for packaged products (additive, idempotent)
-- ===========================================================================

-- Rice variants (1 kg, 2 kg, 5 kg)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Ponni Rice';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '1 kg', 1, 'kg', 620, 30, 'kg', 5, true),
      (v_pid, v_shop, '2 kg', 2, 'kg', 1200, 15, 'kg', 3, true),
      (v_pid, v_shop, '5 kg', 5, 'kg', 2900, 8, 'kg', 2, true);
  END IF;
END $$;

-- Wheat variants (1 kg, 2 kg, 5 kg)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Wheat';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '1 kg', 1, 'kg', 340, 20, 'kg', 5, true),
      (v_pid, v_shop, '2 kg', 2, 'kg', 650, 10, 'kg', 3, true),
      (v_pid, v_shop, '5 kg', 5, 'kg', 1550, 5, 'kg', 2, true);
  END IF;
END $$;

-- Wheat Flour variants (500 g, 1 kg, 2 kg)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Wheat Flour (Atta)';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '500 g', 500, 'g', 230, 20, 'kg', 5, true),
      (v_pid, v_shop, '1 kg', 1, 'kg', 420, 12, 'kg', 3, true),
      (v_pid, v_shop, '2 kg', 2, 'kg', 800, 8, 'kg', 2, true);
  END IF;
END $$;

-- Toor Dal variants (500 g, 1 kg)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Toor Dal';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '500 g', 500, 'g', 750, 30, 'kg', 5, true),
      (v_pid, v_shop, '1 kg', 1, 'kg', 1400, 15, 'kg', 3, true);
  END IF;
END $$;

-- Turmeric Powder variants (50 g, 100 g, 200 g, 500 g)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Turmeric Powder';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '50 g', 50, 'g', 25, 50, 'kg', 5, true),
      (v_pid, v_shop, '100 g', 100, 'g', 45, 30, 'kg', 5, true),
      (v_pid, v_shop, '200 g', 200, 'g', 80, 20, 'kg', 3, true),
      (v_pid, v_shop, '500 g', 500, 'g', 180, 10, 'kg', 2, true);
  END IF;
END $$;

-- Chilli Powder variants (50 g, 100 g, 200 g, 500 g)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Chilli Powder';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '50 g', 50, 'g', 30, 60, 'kg', 5, true),
      (v_pid, v_shop, '100 g', 100, 'g', 55, 35, 'kg', 5, true),
      (v_pid, v_shop, '200 g', 200, 'g', 100, 25, 'kg', 3, true),
      (v_pid, v_shop, '500 g', 500, 'g', 220, 12, 'kg', 2, true);
  END IF;
END $$;

-- Milk variants (500 ml, 1 litre)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Milk';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '500 ml', 500, 'ml', 300, 20, 'litre', 3, true),
      (v_pid, v_shop, '1 litre', 1, 'litre', 550, 12, 'litre', 3, true);
  END IF;
END $$;

-- Curd variants (200 ml, 500 ml, 1 litre)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Curd';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '200 ml', 200, 'ml', 200, 15, 'litre', 3, true),
      (v_pid, v_shop, '500 ml', 500, 'ml', 400, 10, 'litre', 3, true),
      (v_pid, v_shop, '1 litre', 1, 'litre', 700, 8, 'litre', 2, true);
  END IF;
END $$;

-- Cooking Oil variants (500 ml, 1 litre, 2 litre)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Cooking Oil (Sunflower)';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '500 ml', 500, 'ml', 850, 20, 'litre', 3, true),
      (v_pid, v_shop, '1 litre', 1, 'litre', 1600, 12, 'litre', 3, true),
      (v_pid, v_shop, '2 litre', 2, 'litre', 3100, 8, 'litre', 2, true);
  END IF;
END $$;

-- Coconut Oil variants (100 ml, 200 ml, 500 ml)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Coconut Oil';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '100 ml', 100, 'ml', 250, 30, 'litre', 3, true),
      (v_pid, v_shop, '200 ml', 200, 'ml', 480, 20, 'litre', 3, true),
      (v_pid, v_shop, '500 ml', 500, 'ml', 1100, 12, 'litre', 2, true);
  END IF;
END $$;

-- Coffee Powder variants (100 g, 200 g, 500 g)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Coffee Powder';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '100 g', 100, 'g', 480, 50, 'kg', 5, true),
      (v_pid, v_shop, '200 g', 200, 'g', 950, 20, 'kg', 3, true),
      (v_pid, v_shop, '500 g', 500, 'g', 2300, 10, 'kg', 2, true);
  END IF;
END $$;

-- Biscuits variants (Small packet, Family packet)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Biscuits';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, 'Small packet', 1, 'packet', 200, 40, 'packet', 10, true),
      (v_pid, v_shop, 'Family packet', 1, 'packet', 800, 20, 'packet', 5, true);
  END IF;
END $$;

-- Vermicelli variants (200 g, 500 g)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Vermicelli';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, '200 g', 200, 'g', 400, 15, 'packet', 5, true),
      (v_pid, v_shop, '500 g', 500, 'g', 900, 10, 'packet', 3, true);
  END IF;
END $$;

-- Instant Noodles variants (Single packet, Multipack)
DO $$
DECLARE
  v_shop uuid := '11111111-1111-4111-8111-111111111111';
  v_pid uuid;
BEGIN
  SELECT id INTO v_pid FROM public.products WHERE shop_id = v_shop AND name = 'Instant Noodles';
  IF v_pid IS NOT NULL THEN
    DELETE FROM public.product_package_variants WHERE product_id = v_pid AND shop_id = v_shop;
    INSERT INTO public.product_package_variants (product_id, shop_id, package_name, content_qty, content_unit, price_paise, stock_qty, stock_unit, low_stock_threshold, is_active)
    VALUES
      (v_pid, v_shop, 'Single packet', 1, 'packet', 250, 30, 'packet', 5, true),
      (v_pid, v_shop, 'Multipack (5)', 5, 'packet', 1100, 15, 'packet', 3, true);
  END IF;
END $$;
