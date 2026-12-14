-- Household Launcher — Finance
--
-- The household's Chase and TD accounts: each balance and when it was last
-- seen, every transaction, and the alerts worth a look. It shows money and
-- never moves any: nothing here pays, transfers or sends.
--
-- Where the rows come from: Nano reads the banks' alert emails and writes
-- what they say here, signed in like every phone and under row-level
-- security (docs/finance-contract.md is her side of it). Avi and Jackie read
-- them, rename accounts, fix categories and mark alerts seen. Nobody deletes
-- a row from the app: not a member, not Nano.
--
--   fin_settings      one row: the alert lines (charges over $500, balances under $100)
--   fin_accounts      each account: bank, kind, nickname, last 4, balance and when
--   fin_transactions  every transaction, signed: negative is money out
--   fin_alerts        charges over the line, Nano's "unusual" flags, low and overdrawn balances
--   fin_alert_seen    which member has seen which alert
--
-- Never stored, and refused by the checks below wherever a check can see it:
-- full account or card numbers, routing numbers, and email text. An account
-- keeps its last 4 digits only. No text column takes a run of nine or more
-- digits, however they are spaced or punctuated, a line break, or more than
-- a short line. An email is referred to only by a SHA-256 hash of its id.
--
-- Who: members granted the finance app (owners have every app), each signed
-- in as themselves. The old shared sign-in, which is nobody in particular,
-- gets nothing here. Nano through her own policies below: she reads
-- everything, adds accounts, transactions, balances and alerts, sets
-- categories and corrects her own rows. She never deletes.
--
-- Safe to run more than once. Run it after 031_nano_pairing.sql.
--
-- It also redefines two of 029_nano.sql's functions with Finance added:
-- nano_tables() (the list of every app table Nano works in) and nano_reach()
-- (Finance is never reached for a friend). If 029 is ever run again, run
-- this file again after it.
--
-- Nothing personal goes in this file: the repository is public.

-- ---------------------------------------------------------------------------
-- 1. What a text column may hold
-- ---------------------------------------------------------------------------

/*
  No run of nine or more digits once everything that isn't a letter or a
  digit is taken out: "4111 1111 1111 1111", "4111-1111-1111-1111" and a
  routing number all fail; "Store 0042", "••4417" and "Dec 14" pass.
*/
create or replace function fin_no_long_numbers(t text) returns boolean
language sql immutable set search_path = public as $$
  select regexp_replace(coalesce(t, ''), '[^[:alnum:]]', '', 'g') !~ '[0-9]{9,}'
$$;

/* One short line: at most `max_len` characters, no line breaks or tabs, no long numbers. */
create or replace function fin_short_line(t text, max_len integer) returns boolean
language sql immutable set search_path = public as $$
  select t is null or (length(t) <= max_len and t !~ '[\r\n\t]' and fin_no_long_numbers(t))
$$;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

create table if not exists fin_settings (
  singleton          boolean primary key default true check (singleton),
  -- A charge bigger than this (in cents) raises an alert. $500 to start.
  alert_over_cents   integer not null default 50000 check (alert_over_cents between 100 and 10000000),
  -- A checking or savings balance dropping under this raises an alert. $100 to start.
  low_balance_cents  integer not null default 10000 check (low_balance_cents between 0 and 10000000),
  updated_by         uuid references profiles(id) on delete set null,
  updated_at         timestamptz not null default now()
);
insert into fin_settings (singleton) values (true) on conflict (singleton) do nothing;

create table if not exists fin_accounts (
  id             uuid primary key default gen_random_uuid(),
  institution    text not null check (institution in ('chase', 'td')),
  kind           text not null check (kind in ('checking', 'savings', 'credit_card')),
  nickname       text not null check (length(trim(nickname)) between 1 and 30 and fin_short_line(nickname, 30)),
  -- The last four digits and nothing else.
  last4          text not null check (last4 ~ '^[0-9]{4}$'),
  -- The balance as the bank states it, in cents: for a card, what is owed.
  -- Null until the first one arrives; then always with the time it was true.
  balance_cents  bigint check (balance_cents is null or abs(balance_cents) < 100000000000),
  balance_at     timestamptz,
  -- Out of the vault and its totals (a closed account), not deleted.
  hidden         boolean not null default false,
  created_by     uuid references profiles(id) on delete set null,
  updated_by     uuid references profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint fin_accounts_balance_dated check ((balance_cents is null) = (balance_at is null)),
  constraint fin_accounts_one_per_card unique (institution, kind, last4)
);

create table if not exists fin_transactions (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references fin_accounts(id) on delete restrict,
  posted_at     timestamptz not null,
  -- Signed cents: negative is money out (a purchase, a withdrawal, a card
  -- charge); positive is money in (a deposit, a refund, a card payment).
  amount_cents  bigint not null check (amount_cents <> 0 and abs(amount_cents) < 100000000000),
  merchant      text not null check (length(trim(merchant)) between 1 and 60 and fin_short_line(merchant, 60)),
  description   text check (fin_short_line(description, 120)),
  category      text check (category is null or category ~ '^[A-Za-z][A-Za-z &/''-]{0,29}$'),
  -- Who set the category last. A member's choice is never overwritten by Nano.
  category_by   uuid references profiles(id) on delete set null,
  source        text not null default 'email' check (source in ('email')),
  -- SHA-256 (hex) of the email's id: never the email itself.
  source_ref    text not null check (source_ref ~ '^[0-9a-f]{64}$'),
  created_by    uuid references profiles(id) on delete set null,
  updated_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- The idempotency rule: one email is one transaction per account.
  constraint fin_transactions_once unique (account_id, source_ref)
);
create index if not exists fin_transactions_posted on fin_transactions (posted_at desc);
create index if not exists fin_transactions_account on fin_transactions (account_id, posted_at desc);

create table if not exists fin_alerts (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('large', 'unusual', 'low_balance', 'overdrawn')),
  -- Filled in from the transaction when there is one (see fin_alert_fill).
  account_id       uuid not null references fin_accounts(id) on delete cascade,
  transaction_id   uuid references fin_transactions(id) on delete cascade,
  -- The charge (signed, as in the transaction) or the balance.
  amount_cents     bigint check (amount_cents is null or abs(amount_cents) < 100000000000),
  -- The line it crossed, for 'large' and 'low_balance'.
  threshold_cents  bigint,
  -- Nano's reason for an 'unusual' flag, in her own words.
  note             text check (fin_short_line(note, 140)),
  -- When the thing it is about happened: the transaction, or the balance.
  as_of            timestamptz not null,
  created_by       uuid references profiles(id) on delete set null,
  updated_by       uuid references profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint fin_alerts_about check (
    (kind = 'large' and transaction_id is not null)
    or (kind in ('low_balance', 'overdrawn') and transaction_id is null)
    or kind = 'unusual'
  )
);
-- One alert of a kind per transaction, and per account balance.
create unique index if not exists fin_alerts_per_transaction on fin_alerts (kind, transaction_id) where transaction_id is not null;
create unique index if not exists fin_alerts_per_balance on fin_alerts (kind, account_id, as_of) where transaction_id is null;
create index if not exists fin_alerts_newest on fin_alerts (as_of desc);

create table if not exists fin_alert_seen (
  id          uuid primary key default gen_random_uuid(),
  alert_id    uuid not null references fin_alerts(id) on delete cascade,
  profile_id  uuid not null references profiles(id) on delete cascade,
  seen_at     timestamptz not null default now(),
  constraint fin_alert_seen_once unique (alert_id, profile_id)
);

-- ---------------------------------------------------------------------------
-- 3. Who may change what, column by column
-- ---------------------------------------------------------------------------

/* Whoever is making this change: Nano, or the member signed in. */
create or replace function fin_actor() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(nano_id(), current_profile_id())
$$;

/*
  Before every insert and update on the money tables.

  Stamps who and when. Then holds each writer to their columns; a change to
  anything else is refused, not quietly dropped:

    a member   the account's nickname and hidden; a transaction's category;
               the settings
    Nano       an account's balance (only ever forward in time); a
               category nobody in the household has set; and on rows she
               added herself, the facts she might have misread
    nobody     ids, where a row came from, who made it, or when

  A change from the SQL editor (no session) is maintenance and passes.
  Rows made by the alert triggers below belong to nobody.
*/
create or replace function fin_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  me       uuid := fin_actor();
  is_nano  boolean := nano_id() is not null;
  allowed  text[] := array['updated_at', 'updated_by'];
  mine     boolean;
begin
  if tg_op = 'INSERT' then
    if tg_table_name <> 'fin_settings' then
      new.created_by := case when pg_trigger_depth() > 1 then null else coalesce(me, new.created_by) end;
      new.created_at := now();
    end if;
    new.updated_by := case when pg_trigger_depth() > 1 then null else coalesce(me, new.updated_by) end;
    new.updated_at := now();
    if tg_table_name = 'fin_transactions' then
      new.category_by := case when new.category is null then null else new.created_by end;
    end if;
    return new;
  end if;

  new.updated_at := now();
  new.updated_by := coalesce(me, new.updated_by);
  if auth.uid() is null then return new; end if;
  if me is null then raise exception 'finance: sign in as yourself to change this'; end if;

  if tg_table_name = 'fin_settings' then
    if is_nano then raise exception 'finance: the settings are Avi''s and Jackie''s'; end if;
    allowed := allowed || array['alert_over_cents', 'low_balance_cents'];

  elsif tg_table_name = 'fin_accounts' then
    mine := old.created_by is not distinct from nano_id();
    if is_nano then
      allowed := allowed || array['balance_cents', 'balance_at'];
      if mine then allowed := allowed || array['institution', 'kind', 'last4']; end if;
      -- An older balance never replaces a newer one: emails arrive out of order.
      if old.balance_at is not null and (new.balance_at is null or new.balance_at < old.balance_at) then
        new.balance_cents := old.balance_cents;
        new.balance_at := old.balance_at;
      end if;
    else
      allowed := allowed || array['nickname', 'hidden'];
    end if;

  elsif tg_table_name = 'fin_transactions' then
    mine := old.created_by is not distinct from nano_id();
    if is_nano then
      if old.category_by is null or old.category_by = nano_id() then
        allowed := allowed || array['category', 'category_by'];
      end if;
      if mine then allowed := allowed || array['posted_at', 'amount_cents', 'merchant', 'description']; end if;
    else
      allowed := allowed || array['category', 'category_by'];
    end if;
    if new.category is distinct from old.category then
      new.category_by := case when new.category is null then null else me end;
    else
      new.category_by := old.category_by;
    end if;

  elsif tg_table_name = 'fin_alerts' then
    mine := old.created_by is not distinct from nano_id();
    if is_nano and mine then allowed := allowed || array['note']; end if;
  end if;

  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'finance: % can''t be changed that way here', tg_table_name
      using hint = case when is_nano then 'see docs/finance-contract.md' else 'members change nicknames, categories and the alert lines' end;
  end if;
  return new;
end $$;

/* Nobody deletes from the app, Nano least of all — not even through an undo. */
create or replace function fin_no_nano_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  if nano_id() is not null then
    raise exception 'finance: Nano never deletes money rows';
  end if;
  return old;
end $$;

/* An alert about a transaction is about that transaction's account. */
create or replace function fin_alert_fill() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.transaction_id is not null then
    select t.account_id into new.account_id from fin_transactions t where t.id = new.transaction_id;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts'] loop
    execute format('drop trigger if exists fin_guard on %I', t);
    execute format('create trigger fin_guard before insert or update on %I
                      for each row execute function fin_guard()', t);
  end loop;
  foreach t in array array['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen'] loop
    execute format('drop trigger if exists fin_no_nano_delete on %I', t);
    execute format('create trigger fin_no_nano_delete before delete on %I
                      for each row execute function fin_no_nano_delete()', t);
  end loop;
end $$;

drop trigger if exists fin_alert_fill on fin_alerts;
create trigger fin_alert_fill before insert or update of transaction_id on fin_alerts
  for each row execute function fin_alert_fill();

-- ---------------------------------------------------------------------------
-- 4. Alerts the database raises by itself
-- ---------------------------------------------------------------------------

/*
  A charge over the line. Money moved between the household's own accounts
  (category "Transfers") is not a charge. Uses the line as it stands when the
  transaction arrives; changing it later doesn't rewrite old alerts.
*/
create or replace function fin_alert_large() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  line integer := coalesce((select alert_over_cents from fin_settings where singleton), 50000);
begin
  if new.amount_cents < 0 and -new.amount_cents > line and coalesce(new.category, '') <> 'Transfers' then
    insert into fin_alerts (kind, account_id, transaction_id, amount_cents, threshold_cents, as_of)
    values ('large', new.account_id, new.id, new.amount_cents, line, new.posted_at)
    on conflict (kind, transaction_id) where transaction_id is not null do nothing;
  end if;
  return null;
end $$;

/*
  A checking or savings balance crossing under the low line, or under zero.
  Only on the way down: a balance that stays low doesn't raise one alert per
  email.
*/
create or replace function fin_alert_balance() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  line   integer := coalesce((select low_balance_cents from fin_settings where singleton), 10000);
  before bigint := case when tg_op = 'UPDATE' then old.balance_cents end;
begin
  if new.kind = 'credit_card' or new.balance_cents is null then return null; end if;
  if tg_op = 'UPDATE' and new.balance_at is not distinct from old.balance_at then return null; end if;
  if new.balance_cents < 0 and (before is null or before >= 0) then
    insert into fin_alerts (kind, account_id, amount_cents, as_of)
    values ('overdrawn', new.id, new.balance_cents, new.balance_at)
    on conflict (kind, account_id, as_of) where transaction_id is null do nothing;
  elsif new.balance_cents >= 0 and new.balance_cents < line and (before is null or before >= line) then
    insert into fin_alerts (kind, account_id, amount_cents, threshold_cents, as_of)
    values ('low_balance', new.id, new.balance_cents, line, new.balance_at)
    on conflict (kind, account_id, as_of) where transaction_id is null do nothing;
  end if;
  return null;
end $$;

drop trigger if exists fin_alert_large on fin_transactions;
create trigger fin_alert_large after insert on fin_transactions
  for each row execute function fin_alert_large();
drop trigger if exists fin_alert_balance on fin_accounts;
create trigger fin_alert_balance after insert or update of balance_cents, balance_at on fin_accounts
  for each row execute function fin_alert_balance();

-- ---------------------------------------------------------------------------
-- 5. Members: row-level security
-- ---------------------------------------------------------------------------

/*
  A member with the finance app, signed in as themselves. Not the old shared
  sign-in (it belongs to nobody) and not Nano (her reach is section 6).
*/
create or replace function fin_member() returns boolean
language sql stable security definer set search_path = public as $$
  select current_profile_id() is not null and has_app('finance')
$$;

alter table fin_settings enable row level security;
alter table fin_accounts enable row level security;
alter table fin_transactions enable row level security;
alter table fin_alerts enable row level security;
alter table fin_alert_seen enable row level security;

-- The publishable key on its own reaches none of it.
revoke all on fin_settings, fin_accounts, fin_transactions, fin_alerts, fin_alert_seen from anon;

do $$
declare
  t text;
  p text;
begin
  foreach t in array array['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen'] loop
    foreach p in array array['fin_read', 'fin_update', 'fin_seen_insert', 'fin_seen_delete'] loop
      execute format('drop policy if exists %I on %I', p, t);
    end loop;
  end loop;
end $$;

-- Read: everything, for a member with the app. Seen marks: their own.
create policy fin_read on fin_settings for select to authenticated using ((select fin_member()));
create policy fin_read on fin_accounts for select to authenticated using ((select fin_member()));
create policy fin_read on fin_transactions for select to authenticated using ((select fin_member()));
create policy fin_read on fin_alerts for select to authenticated using ((select fin_member()));
create policy fin_read on fin_alert_seen for select to authenticated
  using ((select fin_member()) and profile_id = (select current_profile_id()));

-- Change: nicknames, categories and the settings (fin_guard holds the columns).
-- No insert and no delete: the rows come from Nano.
create policy fin_update on fin_settings for update to authenticated
  using ((select fin_member())) with check ((select fin_member()));
create policy fin_update on fin_accounts for update to authenticated
  using ((select fin_member())) with check ((select fin_member()));
create policy fin_update on fin_transactions for update to authenticated
  using ((select fin_member())) with check ((select fin_member()));

-- Seen: a member marks (and unmarks) their own.
create policy fin_seen_insert on fin_alert_seen for insert to authenticated
  with check ((select fin_member()) and profile_id = (select current_profile_id()));
create policy fin_seen_delete on fin_alert_seen for delete to authenticated
  using ((select fin_member()) and profile_id = (select current_profile_id()));

-- ---------------------------------------------------------------------------
-- 6. Nano
-- ---------------------------------------------------------------------------

/*
  029's list of every app table Nano works in, with Finance's five added.
  The registry (src/launcher/registry.ts) names the same tables, and
  src/launcher/registry-nano.test.ts reads this, the latest definition.
*/
create or replace function nano_tables() returns table (tbl text, app text, owners text)
language sql immutable set search_path = public as $$
  values
    ('todos',              'things',       'array[created_by, claimed_by]'),
    ('chores',             'things',       'array[created_by, claimed_by]'),
    ('shopping_items',     'things',       'array[created_by, claimed_by]'),
    ('stores',             'things',       null),
    ('wishlist_items',     'things',       'array[owner_id, created_by]'),
    ('things_stock',       'things',       'array[created_by]'),
    ('debts',              'owe',          'array[nano_owe_member(counterparty_key)]'),
    ('dishes',             'meals',        'array[created_by]'),
    ('meals',              'meals',        'array[created_by]'),
    ('meal_templates',     'meals',        'array[created_by]'),
    ('lexicon_entries',    'encyclopedia', 'array[created_by]'),
    ('watch_shows',        'watched',      'array[created_by, shelf_owner]'),
    ('watch_seasons',      'watched',      'array[created_by]'),
    ('watch_ratings',      'watched',      'array[profile_id]'),
    ('watch_views',        'watched',      'array[created_by]'),
    ('watch_settings',     'watched',      null),
    ('inventory_items',    'inventory',    'array[created_by]'),
    ('ms_settings',        'medschool',    null),
    ('ms_tasks',           'medschool',    null),
    ('ms_counters',        'medschool',    null),
    ('ms_counter_logs',    'medschool',    null),
    ('ms_eligibility',     'medschool',    null),
    ('ms_letters',         'medschool',    null),
    ('ms_courses',         'medschool',    null),
    ('ms_practice',        'medschool',    null),
    ('ms_questions',       'medschool',    null),
    ('ms_experiences',     'medschool',    null),
    ('ms_experience_logs', 'medschool',    null),
    ('ms_experience_steps','medschool',    null),
    ('fin_accounts',       'finance',      null),
    ('fin_transactions',   'finance',      null),
    ('fin_alerts',         'finance',      null),
    ('fin_alert_seen',     'finance',      null),
    ('fin_settings',       'finance',      null)
$$;

/*
  029's nano_reach(), unchanged but for Finance joining the apps a friend's
  request never reaches. Avi and Jackie (and Nano on her own) reach it.
*/
create or replace function nano_reach(app text, owners uuid[], writing boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  who    uuid;
  v_role text;
begin
  if nano_id() is null or app = 'mikvah' then return false; end if;
  who := nano_acting_for();
  if who is not null then
    select p.role into v_role from profiles p where p.id = who;
  end if;

  if who is null or v_role = 'owner' then
    if writing and app = 'medschool' then
      return coalesce((select medschool_writes from nano_settings where singleton), false);
    end if;
    return true;
  end if;

  if app in ('medschool', 'encyclopedia', 'activity', 'finance') then return false; end if;
  if app <> 'things' and not profile_has_app(who, app) then return false; end if;
  if writing and app = 'owe' then return false; end if;
  if owners is null then return not writing; end if;
  return who = any(owners);
end $$;

/*
  Her policies, written out rather than made by 029's loop: Finance gives
  her less than the other apps. She reads all five tables; adds accounts,
  transactions and alerts; updates accounts, transactions and her own
  alerts (fin_guard says which columns). Never the settings or anyone's
  seen marks, and never a delete: there is no delete policy for her here,
  and fin_no_nano_delete refuses one that comes another way.
*/
do $$
declare t text;
begin
  foreach t in array array['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen'] loop
    execute format('drop policy if exists nano_read on %I', t);
    execute format('drop policy if exists nano_insert on %I', t);
    execute format('drop policy if exists nano_update on %I', t);
    execute format('drop policy if exists nano_delete on %I', t);
    execute format('create policy nano_read on %I for select to authenticated
                      using ((select nano_id()) is not null and nano_reach(''finance'', null, false))', t);
  end loop;
  foreach t in array array['fin_accounts', 'fin_transactions', 'fin_alerts'] loop
    execute format('create policy nano_insert on %I for insert to authenticated
                      with check ((select nano_id()) is not null and nano_reach(''finance'', null, true))', t);
    execute format('create policy nano_update on %I for update to authenticated
                      using ((select nano_id()) is not null and nano_reach(''finance'', null, true))
                      with check ((select nano_id()) is not null and nano_reach(''finance'', null, true))', t);
  end loop;
end $$;

-- Her change log, the refusals and the dry run, as on every other app table (029, section 5).
do $$
declare
  t  text;
  pk text;
begin
  foreach t in array array['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen'] loop
    pk := case when t = 'fin_settings' then 'singleton' else 'id' end;
    execute format('drop trigger if exists nano_audit on %I', t);
    execute format('create trigger nano_audit after insert or update or delete on %I
                      for each row execute function nano_audit(%L)', t, pk);
    execute format('drop trigger if exists nano_guard_delete on %I', t);
    execute format('create trigger nano_guard_delete after delete on %I referencing old table as old_rows
                      for each statement execute function nano_guard()', t);
    execute format('drop trigger if exists nano_guard_update on %I', t);
    execute format('create trigger nano_guard_update after update on %I referencing new table as new_rows
                      for each statement execute function nano_guard()', t);
    execute format('drop trigger if exists zz_nano_dry_run on %I', t);
    execute format('create trigger zz_nano_dry_run after insert or update or delete on %I
                      for each statement execute function nano_dry_run()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Realtime, grants and notes
-- ---------------------------------------------------------------------------

-- REPLICA IDENTITY FULL is what lets updates and deletes reach phones under RLS.
do $$
declare t text;
begin
  foreach t in array array['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen'] loop
    execute format('alter table %I replica identity full', t);
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- Internal: never callable through the API.
revoke execute on function fin_guard() from public, anon, authenticated;
revoke execute on function fin_no_nano_delete() from public, anon, authenticated;
revoke execute on function fin_alert_fill() from public, anon, authenticated;
revoke execute on function fin_alert_large() from public, anon, authenticated;
revoke execute on function fin_alert_balance() from public, anon, authenticated;

-- RLS helpers: signed-in only.
revoke execute on function fin_member() from public, anon;
revoke execute on function fin_actor() from public, anon;
grant execute on function fin_member(), fin_actor() to authenticated;

comment on table fin_accounts is 'Finance: the household''s Chase and TD accounts. Last 4 digits only; balance as the bank states it. Written by Nano from alert emails (docs/finance-contract.md).';
comment on table fin_transactions is 'Finance: every transaction, signed (negative is money out). source_ref is a SHA-256 of the email''s id, unique per account; never the email.';
comment on table fin_alerts is 'Finance: charges over the line and low or overdrawn balances (raised by triggers), and Nano''s unusual flags.';
comment on table fin_alert_seen is 'Finance: which member has seen which alert. Each member reads and writes only their own.';
comment on table fin_settings is 'Finance: the alert lines. Changed by members with the app; read by Nano.';
