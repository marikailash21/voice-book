-- ===========================================================================
-- VoiceBook — expense audit trail
-- Track edits to expense records for accountability.
-- ===========================================================================

create table if not exists public.expense_edits (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references public.shops(id) on delete cascade,
  expense_id    uuid not null references public.expenses(id) on delete cascade,
  old_amount_paise bigint,
  new_amount_paise bigint,
  old_category  text,
  new_category  text,
  old_note      text,
  new_note      text,
  changed_at    timestamptz not null default now(),
  changed_by    uuid references auth.users(id) on delete set null
);

create index if not exists expense_edits_expense_idx on public.expense_edits(expense_id, changed_at desc);

alter table public.expense_edits enable row level security;

drop policy if exists expense_edits_all on public.expense_edits;
create policy expense_edits_all on public.expense_edits
  for all to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

-- RPC: edit_expense (with audit trail)
create or replace function public.edit_expense(
  p_shop_id uuid,
  p_expense_id uuid,
  p_amount_paise bigint,
  p_category text,
  p_note text
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_expense public.expenses;
  v_old_amount bigint;
  v_old_category text;
  v_old_note text;
begin
  if auth.uid() is not null and not public.is_shop_member(p_shop_id) then
    raise exception 'not a member of this shop' using errcode = '42501';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'invalid amount' using errcode = '22023';
  end if;

  select * into v_expense from public.expenses
    where id = p_expense_id and shop_id = p_shop_id;

  if v_expense.id is null then
    raise exception 'expense not found' using errcode = '22023';
  end if;

  v_old_amount := v_expense.amount_paise;
  v_old_category := v_expense.category;
  v_old_note := v_expense.note;

  update public.expenses
    set amount_paise = p_amount_paise,
        category = coalesce(nullif(p_category,''), 'other'),
        note = p_note
    where id = p_expense_id;

  insert into public.expense_edits (shop_id, expense_id, old_amount_paise, new_amount_paise,
                                     old_category, new_category, old_note, new_note, changed_by)
  values (p_shop_id, p_expense_id, v_old_amount, p_amount_paise,
          v_old_category, coalesce(nullif(p_category,''), 'other'),
          v_old_note, p_note, auth.uid());

  return jsonb_build_object('expense_id', p_expense_id, 'edited', true);
end $$;

revoke execute on function public.edit_expense(uuid,uuid,bigint,text,text) from public, anon;
grant execute on function public.edit_expense(uuid,uuid,bigint,text,text) to authenticated, service_role;
