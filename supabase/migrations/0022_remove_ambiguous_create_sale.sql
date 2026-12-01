-- PostgREST cannot choose between the original seven-argument RPC and the
-- numeric-safe ten-argument version (whose final arguments have defaults).
-- Keep the numeric-safe implementation as the single callable function.
drop function if exists public.create_sale(uuid, jsonb, text, uuid, text, text, text);
drop function if exists public.create_sale(uuid, jsonb, text, uuid, text, text, text, uuid);
drop function if exists public.create_sale(uuid, jsonb, text, uuid, text, text, text, uuid, boolean);

notify pgrst, 'reload schema';
