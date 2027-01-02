-- A savings plan: a goal can take a share of every salary from a start date,
-- and each amount moved into it is kept as its own deposit.
-- Safe to run more than once, and safe to run before the app is updated.

alter table public.savings_goals
  add column if not exists save_percent numeric(5,2)
    check (save_percent is null or (save_percent > 0 and save_percent <= 100)),
  add column if not exists start_date date;

create table if not exists public.savings_deposits (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  date date not null,
  -- Negative when money is taken back out.
  amount_cents bigint not null check (amount_cents <> 0),
  created_at timestamptz not null default now()
);
create index if not exists savings_deposits_goal_idx on public.savings_deposits (goal_id, date);
create index if not exists savings_deposits_owner_idx on public.savings_deposits (owner);

alter table public.savings_deposits enable row level security;
drop policy if exists "select own" on public.savings_deposits;
drop policy if exists "insert own" on public.savings_deposits;
drop policy if exists "delete own" on public.savings_deposits;
create policy "select own" on public.savings_deposits for select using (owner = auth.uid());
create policy "insert own" on public.savings_deposits for insert with check (owner = auth.uid());
create policy "delete own" on public.savings_deposits for delete using (owner = auth.uid());

-- Both run as the signed-in user, so the row policies above still apply.
-- The app picks each id, so sending the same deposit twice adds it once.
create or replace function public.add_savings_deposits(deposits jsonb)
returns void
language sql
security invoker
set search_path = public
as $$
  with added as (
    insert into savings_deposits (id, owner, goal_id, date, amount_cents)
    select (r->>'id')::uuid, auth.uid(), g.id, (r->>'date')::date, (r->>'amount_cents')::bigint
    from jsonb_array_elements(deposits) r
    join savings_goals g on g.id = (r->>'goal_id')::uuid and g.owner = auth.uid()
    on conflict (id) do nothing
    returning goal_id, amount_cents
  ), totals as (
    select goal_id, sum(amount_cents)::bigint as cents from added group by goal_id
  )
  update savings_goals g
  set saved_cents = g.saved_cents + t.cents,
      completed_at = case when g.saved_cents + t.cents >= g.target_cents
                          then coalesce(g.completed_at, now()) end
  from totals t
  where g.id = t.goal_id;
$$;

create or replace function public.remove_savings_deposit(deposit_id uuid)
returns void
language sql
security invoker
set search_path = public
as $$
  with removed as (
    delete from savings_deposits
    where id = deposit_id and owner = auth.uid()
    returning goal_id, amount_cents
  )
  update savings_goals g
  set saved_cents = g.saved_cents - r.amount_cents,
      completed_at = case when g.saved_cents - r.amount_cents >= g.target_cents
                          then coalesce(g.completed_at, now()) end
  from removed r
  where g.id = r.goal_id;
$$;

revoke all on function public.add_savings_deposits(jsonb) from public, anon;
revoke all on function public.remove_savings_deposit(uuid) from public, anon;
grant execute on function public.add_savings_deposits(jsonb) to authenticated;
grant execute on function public.remove_savings_deposit(uuid) to authenticated;

-- Extends import_all_data (last changed in 0021) so restoring a backup keeps
-- the plan and its deposits.
create or replace function public.import_all_data(payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
begin
  if v_owner is null then
    raise exception 'not authenticated';
  end if;

  -- Delete children before parents.
  delete from expenses where owner = v_owner;
  delete from bill_payments where owner = v_owner;
  delete from budget_template_categories where owner = v_owner;
  delete from incomes where owner = v_owner;
  delete from recurring_templates where owner = v_owner;
  delete from recurring_incomes where owner = v_owner;
  delete from budget_templates where owner = v_owner;
  delete from budgets where owner = v_owner;
  delete from savings_deposits where owner = v_owner;
  delete from savings_goals where owner = v_owner;
  delete from notes where owner = v_owner;
  delete from categories where owner = v_owner;
  delete from accounts where owner = v_owner;
  delete from category_rules where owner = v_owner;

  -- Insert parents before children.

  insert into budgets (id, owner, name, limit_cents, color, category, year, month, rollover, created_at)
  overriding system value
  select (r->>'id')::bigint, v_owner, r->>'name', (r->>'limit_cents')::bigint,
         r->>'color', r->>'category', (r->>'year')::int, (r->>'month')::int,
         coalesce((r->>'rollover')::boolean, false),
         coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'budgets', '[]'::jsonb)) r;
  perform setval(pg_get_serial_sequence('budgets', 'id'),
    greatest((select coalesce(max(id), 0) from budgets), 1));

  insert into budget_templates (id, owner, name, created_at)
  select coalesce((r->>'id')::uuid, gen_random_uuid()), v_owner, r->>'name',
         coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'budgetTemplates', '[]'::jsonb)) r;

  insert into recurring_incomes (id, owner, source, amount_cents, day_of_month, frequency, anchor_month, notes, created_at)
  overriding system value
  select (r->>'id')::bigint, v_owner, r->>'source', (r->>'amount_cents')::bigint,
         (r->>'day_of_month')::int, coalesce(r->>'frequency', 'monthly'),
         (r->>'anchor_month')::int, r->>'notes', coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'recurringIncomes', '[]'::jsonb)) r;
  perform setval(pg_get_serial_sequence('recurring_incomes', 'id'),
    greatest((select coalesce(max(id), 0) from recurring_incomes), 1));

  insert into recurring_templates (id, owner, budget_id, name, amount_cents, day_of_month, frequency, anchor_month, notes, created_at)
  overriding system value
  select (r->>'id')::bigint, v_owner, (r->>'budget_id')::bigint, r->>'name',
         (r->>'amount_cents')::bigint, (r->>'day_of_month')::int, coalesce(r->>'frequency', 'monthly'),
         (r->>'anchor_month')::int, r->>'notes',
         coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'recurringTemplates', '[]'::jsonb)) r;
  perform setval(pg_get_serial_sequence('recurring_templates', 'id'),
    greatest((select coalesce(max(id), 0) from recurring_templates), 1));

  insert into budget_template_categories (budget_template_id, owner, name, limit_cents, color, category, sort_order)
  select (r->>'budget_template_id')::uuid, v_owner, r->>'name', (r->>'limit_cents')::bigint,
         r->>'color', r->>'category', coalesce((r->>'sort_order')::int, 0)
  from jsonb_array_elements(coalesce(payload->'budgetTemplateCategories', '[]'::jsonb)) r;

  insert into incomes (owner, source, amount_cents, date, notes, recurring_income_id, created_at)
  select v_owner, r->>'source', (r->>'amount_cents')::bigint, (r->>'date')::date, r->>'notes',
         (r->>'recurring_income_id')::bigint, coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'incomes', '[]'::jsonb)) r;

  insert into expenses (owner, budget_id, date, amount_cents, notes, receipt_url, recurring_template_id, split_group_id, created_at)
  select v_owner, (r->>'budget_id')::bigint, (r->>'date')::date, (r->>'amount_cents')::bigint,
         r->>'notes', r->>'receipt_url', (r->>'recurring_template_id')::bigint,
         (r->>'split_group_id')::uuid,
         coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'expenses', '[]'::jsonb)) r;

  insert into bill_payments (id, owner, recurring_template_id, year, month, due_day, paid_date, paid_amount_cents, notes)
  select coalesce((r->>'id')::uuid, gen_random_uuid()), v_owner, (r->>'recurring_template_id')::bigint,
         (r->>'year')::int, (r->>'month')::int, (r->>'due_day')::int,
         (r->>'paid_date')::timestamptz, (r->>'paid_amount_cents')::bigint, r->>'notes'
  from jsonb_array_elements(coalesce(payload->'billPayments', '[]'::jsonb)) r;

  insert into savings_goals (id, owner, name, target_cents, saved_cents, target_date, color, save_percent, start_date, created_at, completed_at)
  select coalesce((r->>'id')::uuid, gen_random_uuid()), v_owner, r->>'name', (r->>'target_cents')::bigint,
         coalesce((r->>'saved_cents')::bigint, 0), (r->>'target_date')::date, r->>'color',
         (r->>'save_percent')::numeric, (r->>'start_date')::date,
         coalesce((r->>'created_at')::timestamptz, now()), (r->>'completed_at')::timestamptz
  from jsonb_array_elements(coalesce(payload->'savingsGoals', '[]'::jsonb)) r;

  -- Straight into the table: the goals above already hold their saved totals.
  insert into savings_deposits (id, owner, goal_id, date, amount_cents, created_at)
  select coalesce((r->>'id')::uuid, gen_random_uuid()), v_owner, (r->>'goal_id')::uuid, (r->>'date')::date,
         (r->>'amount_cents')::bigint, coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'savingsDeposits', '[]'::jsonb)) r;

  insert into notes (id, owner, title, content, created_at, updated_at)
  select coalesce((r->>'id')::uuid, gen_random_uuid()), v_owner, r->>'title', r->>'content',
         coalesce((r->>'created_at')::timestamptz, now()), coalesce((r->>'updated_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'notes', '[]'::jsonb)) r;

  insert into categories (owner, name, created_at)
  select v_owner, r->>'name', coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'categories', '[]'::jsonb)) r;

  insert into accounts (owner, name, type, balance_cents, interest_rate_bps, minimum_payment_cents, created_at)
  select v_owner, r->>'name', r->>'type', coalesce((r->>'balance_cents')::bigint, 0),
         (r->>'interest_rate_bps')::int, (r->>'minimum_payment_cents')::bigint,
         coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'accounts', '[]'::jsonb)) r;

  insert into category_rules (owner, keyword, category, created_at)
  select v_owner, r->>'keyword', r->>'category', coalesce((r->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'categoryRules', '[]'::jsonb)) r;

  if payload ? 'userSettings' then
    insert into user_settings (owner, alert_threshold_percent, savings_floor_cents)
    values (
      v_owner,
      coalesce((payload->'userSettings'->>'alert_threshold_percent')::int, 80),
      coalesce((payload->'userSettings'->>'savings_floor_cents')::bigint, 0)
    )
    on conflict (owner) do update set
      alert_threshold_percent = excluded.alert_threshold_percent,
      savings_floor_cents = excluded.savings_floor_cents;
  end if;
end;
$$;

revoke all on function public.import_all_data(jsonb) from public;
grant execute on function public.import_all_data(jsonb) to authenticated;
