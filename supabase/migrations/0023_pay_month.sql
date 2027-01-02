-- The day a month starts, chosen in Settings, and the items on a receipt.
-- Run after 0022. Safe to run more than once, and before the app is updated.

alter table public.user_settings
  add column if not exists month_start_day integer not null default 1
    check (month_start_day between 1 and 28);

-- [{"name": "Toothpaste", "cents": 3499}]
alter table public.expenses add column if not exists items jsonb;

-- The first day of a month, as in src/lib/payMonth.ts: starting after the
-- 15th, a month begins in the calendar month before the one it's named for.
create or replace function public.month_first_day(y integer, m integer, start_day integer)
returns date
language sql
immutable
set search_path = public
as $$
  select (make_date(y, m, start_day)
          - case when start_day > 15 then interval '1 month' else interval '0' end)::date;
$$;

-- The month a day belongs to, as the 1st of the month it's named for.
create or replace function public.month_of_day(d date, start_day integer)
returns date
language sql
immutable
set search_path = public
as $$
  select (date_trunc('month', d - (start_day - 1))
          + case when start_day > 15 then interval '1 month' else interval '0' end)::date;
$$;

-- Changes the first day and, in the same step, moves every expense onto the
-- budget of the same name in the month it then belongs to. Budgets that don't
-- exist there yet are copied, with their limits.
create or replace function public.set_month_start_day(day integer)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_old integer;
begin
  if v_owner is null then
    raise exception 'not authenticated';
  end if;
  if day is null or day < 1 or day > 28 then
    raise exception 'the day must be from 1 to 28';
  end if;

  select month_start_day into v_old from user_settings where owner = v_owner;
  v_old := coalesce(v_old, 1);

  insert into user_settings (owner, month_start_day) values (v_owner, day)
  on conflict (owner) do update set month_start_day = excluded.month_start_day;

  -- A month with no budgets yet starts with all of the month before's, not
  -- only the ones already spent from.
  insert into budgets (owner, name, limit_cents, color, category, year, month, rollover)
  select v_owner, b.name, b.limit_cents, b.color, b.category,
         extract(year from t.m)::int, extract(month from t.m)::int, b.rollover
  from (select distinct month_of_day(date, day) as m from expenses where owner = v_owner) t
  join budgets b on b.owner = v_owner
    and make_date(b.year, b.month, 1) = (t.m - interval '1 month')::date
  where not exists (
    select 1 from budgets x
    where x.owner = v_owner and make_date(x.year, x.month, 1) = t.m
  );

  insert into budgets (owner, name, limit_cents, color, category, year, month, rollover)
  select distinct on (lower(trim(b.name)), month_of_day(e.date, day))
         v_owner, b.name, b.limit_cents, b.color, b.category,
         extract(year from month_of_day(e.date, day))::int,
         extract(month from month_of_day(e.date, day))::int, b.rollover
  from expenses e
  join budgets b on b.id = e.budget_id
  where e.owner = v_owner
    and not exists (
      select 1 from budgets t
      where t.owner = v_owner
        and lower(trim(t.name)) = lower(trim(b.name))
        and make_date(t.year, t.month, 1) = month_of_day(e.date, day)
    )
  order by lower(trim(b.name)), month_of_day(e.date, day), b.year desc, b.month desc;

  update expenses e
  set budget_id = (
    select t.id from budgets t
    where t.owner = v_owner
      and lower(trim(t.name)) = lower(trim(b.name))
      and make_date(t.year, t.month, 1) = month_of_day(e.date, day)
    order by t.id limit 1
  )
  from budgets b
  where e.owner = v_owner
    and b.id = e.budget_id
    and make_date(b.year, b.month, 1) <> month_of_day(e.date, day);

  -- A paid bill stays paid for the same due date.
  with due as (
    select p.id,
      case when in_first.d >= f.first then in_first.d else least(
        (date_trunc('month', f.first) + interval '1 month')::date + (p.due_day - 1),
        (date_trunc('month', f.first) + interval '2 months')::date - 1
      ) end as d
    from bill_payments p
    cross join lateral (select month_first_day(p.year, p.month, v_old) as first) f
    cross join lateral (select least(
      date_trunc('month', f.first)::date + (p.due_day - 1),
      (date_trunc('month', f.first) + interval '1 month')::date - 1
    ) as d) in_first
    where p.owner = v_owner
  )
  update bill_payments p
  set year = extract(year from month_of_day(due.d, day))::int,
      month = extract(month from month_of_day(due.d, day))::int
  from due
  where p.id = due.id;
end;
$$;

revoke all on function public.set_month_start_day(integer) from public, anon;
grant execute on function public.set_month_start_day(integer) to authenticated;

-- Extends import_all_data (last changed in 0022) so restoring a backup keeps
-- the first day and the receipt items.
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

  insert into expenses (owner, budget_id, date, amount_cents, notes, receipt_url, recurring_template_id, split_group_id, items, created_at)
  select v_owner, (r->>'budget_id')::bigint, (r->>'date')::date, (r->>'amount_cents')::bigint,
         r->>'notes', r->>'receipt_url', (r->>'recurring_template_id')::bigint,
         (r->>'split_group_id')::uuid,
         nullif(r->'items', 'null'::jsonb),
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
    insert into user_settings (owner, alert_threshold_percent, savings_floor_cents, month_start_day)
    values (
      v_owner,
      coalesce((payload->'userSettings'->>'alert_threshold_percent')::int, 80),
      coalesce((payload->'userSettings'->>'savings_floor_cents')::bigint, 0),
      coalesce((payload->'userSettings'->>'month_start_day')::int, 1)
    )
    on conflict (owner) do update set
      alert_threshold_percent = excluded.alert_threshold_percent,
      savings_floor_cents = excluded.savings_floor_cents,
      month_start_day = excluded.month_start_day;
  end if;
end;
$$;

revoke all on function public.import_all_data(jsonb) from public;
grant execute on function public.import_all_data(jsonb) to authenticated;
