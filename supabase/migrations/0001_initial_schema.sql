-- MisFinanzas: esquema inicial Postgres + Row-Level Security (RLS)
-- Aislamiento estricto por propietario (owner_id) y borrado logico (deleted_at)
-- para sincronizacion offline-first con resolucion determinista de conflictos.

-- 1. Catalogo de monedas (ISO-4217 y personalizadas)
create table public.currencies (
  owner_id uuid not null references auth.users(id) on delete cascade,
  code text not null check (char_length(code) between 1 and 12),
  symbol text not null check (char_length(symbol) between 1 and 12),
  name text not null,
  decimals smallint not null check (decimals between 0 and 4),
  is_custom boolean not null default false,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, code)
);

-- 2. Cuentas financieras
create table public.accounts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  kind text not null check (kind in ('cash', 'bank', 'high_yield', 'investment', 'credit_card', 'debt')),
  currency text not null,
  initial_balance_minor bigint not null default 0,
  credit_limit_minor bigint,
  cutoff_day smallint check (cutoff_day is null or cutoff_day between 1 and 31),
  payment_due_day smallint check (payment_due_day is null or payment_due_day between 1 and 31),
  annual_rate_bps integer,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id)
);

-- 3. Categorias y presupuestos mensuales
create table public.categories (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name_key text,
  custom_name text,
  kind text not null check (kind in ('expense', 'income')),
  color_key text not null check (color_key in ('food', 'traffic', 'housing', 'home', 'shopping', 'health', 'fun', 'subs', 'salary', 'invest', 'other')),
  budget_minor bigint check (budget_minor is null or budget_minor >= 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id)
);

-- 4. Movimientos contables
create table public.transactions (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  date date not null,
  kind text not null check (kind in ('income', 'expense', 'transfer', 'adjustment')),
  minor_units bigint not null,
  currency text not null,
  account_id text not null,
  destination_account_id text,
  destination_minor_units bigint,
  destination_currency text,
  category_id text,
  description text not null default '',
  installment jsonb check (installment is null or jsonb_typeof(installment) = 'object'),
  recurrence_rule_id text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id)
);

-- 5. Metas de ahorro
create table public.goals (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  target_minor bigint not null check (target_minor >= 0),
  current_minor bigint not null default 0 check (current_minor >= 0),
  monthly_contribution_minor bigint not null default 0 check (monthly_contribution_minor >= 0),
  currency text not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id)
);

-- 6. Reglas recurrentes
create table public.recurrences (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly', 'yearly')),
  start_date date not null,
  end_date date,
  day_of_month smallint check (day_of_month is null or day_of_month between 1 and 31),
  active boolean not null default true,
  template jsonb not null check (jsonb_typeof(template) = 'object'),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id)
);

-- 7. Deudas
create table public.debts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  balance_minor bigint not null check (balance_minor >= 0),
  currency text not null,
  annual_rate_bps integer not null check (annual_rate_bps >= 0),
  minimum_payment_minor bigint not null check (minimum_payment_minor >= 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id)
);

-- 8. Preferencias de la aplicacion
create table public.preferences (
  owner_id uuid not null references auth.users(id) on delete cascade,
  finish text not null default 'paper' check (finish in ('paper', 'fresh')),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  locale text not null default 'es' check (locale in ('es', 'en')),
  base_currency text not null default 'COP',
  hidden_modules text[] not null default '{}',
  tour_completed boolean not null default false,
  is_sample_data boolean not null default false,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id)
);

-- 9. Tabla de tasas de cambio
create table public.rate_tables (
  owner_id uuid not null references auth.users(id) on delete cascade,
  base_currency text not null default 'COP',
  rates_to_base jsonb not null default '{}'::jsonb check (jsonb_typeof(rates_to_base) = 'object'),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id)
);

-- Indices B-tree para sincronizacion incremental y consultas frecuentes
create index currencies_owner_updated_idx on public.currencies (owner_id, updated_at);
create index accounts_owner_updated_idx on public.accounts (owner_id, updated_at);
create index categories_owner_updated_idx on public.categories (owner_id, updated_at);
create index transactions_owner_updated_idx on public.transactions (owner_id, updated_at);
create index transactions_owner_date_idx on public.transactions (owner_id, date);
create index transactions_owner_account_idx on public.transactions (owner_id, account_id);
create index goals_owner_updated_idx on public.goals (owner_id, updated_at);
create index recurrences_owner_updated_idx on public.recurrences (owner_id, updated_at);
create index debts_owner_updated_idx on public.debts (owner_id, updated_at);
create index preferences_owner_updated_idx on public.preferences (owner_id, updated_at);
create index rate_tables_owner_updated_idx on public.rate_tables (owner_id, updated_at);

-- Privilegios minimos: revocar acceso anonimo y conceder solo al rol authenticated
revoke all on table public.currencies from anon;
revoke all on table public.accounts from anon;
revoke all on table public.categories from anon;
revoke all on table public.transactions from anon;
revoke all on table public.goals from anon;
revoke all on table public.recurrences from anon;
revoke all on table public.debts from anon;
revoke all on table public.preferences from anon;
revoke all on table public.rate_tables from anon;

grant select, insert, update, delete on table public.currencies to authenticated;
grant select, insert, update, delete on table public.accounts to authenticated;
grant select, insert, update, delete on table public.categories to authenticated;
grant select, insert, update, delete on table public.transactions to authenticated;
grant select, insert, update, delete on table public.goals to authenticated;
grant select, insert, update, delete on table public.recurrences to authenticated;
grant select, insert, update, delete on table public.debts to authenticated;
grant select, insert, update, delete on table public.preferences to authenticated;
grant select, insert, update, delete on table public.rate_tables to authenticated;

-- Habilitar Row-Level Security (RLS) en las 9 tablas
alter table public.currencies enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.goals enable row level security;
alter table public.recurrences enable row level security;
alter table public.debts enable row level security;
alter table public.preferences enable row level security;
alter table public.rate_tables enable row level security;

-- Politicas RLS explicitas (select, insert, update, delete) para authenticated
-- currencies
create policy currencies_select_own on public.currencies
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy currencies_insert_own on public.currencies
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy currencies_update_own on public.currencies
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy currencies_delete_own on public.currencies
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- accounts
create policy accounts_select_own on public.accounts
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy accounts_insert_own on public.accounts
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy accounts_update_own on public.accounts
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy accounts_delete_own on public.accounts
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- categories
create policy categories_select_own on public.categories
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy categories_insert_own on public.categories
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy categories_update_own on public.categories
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy categories_delete_own on public.categories
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- transactions
create policy transactions_select_own on public.transactions
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy transactions_insert_own on public.transactions
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy transactions_update_own on public.transactions
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy transactions_delete_own on public.transactions
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- goals
create policy goals_select_own on public.goals
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy goals_insert_own on public.goals
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy goals_update_own on public.goals
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy goals_delete_own on public.goals
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- recurrences
create policy recurrences_select_own on public.recurrences
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy recurrences_insert_own on public.recurrences
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy recurrences_update_own on public.recurrences
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy recurrences_delete_own on public.recurrences
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- debts
create policy debts_select_own on public.debts
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy debts_insert_own on public.debts
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy debts_update_own on public.debts
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy debts_delete_own on public.debts
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- preferences
create policy preferences_select_own on public.preferences
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy preferences_insert_own on public.preferences
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy preferences_update_own on public.preferences
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy preferences_delete_own on public.preferences
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- rate_tables
create policy rate_tables_select_own on public.rate_tables
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy rate_tables_insert_own on public.rate_tables
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy rate_tables_update_own on public.rate_tables
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy rate_tables_delete_own on public.rate_tables
  for delete to authenticated
  using ((select auth.uid()) = owner_id);
