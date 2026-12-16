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
-- Who: the household's owners (Avi and Jackie), each signed in as
-- themselves. Nobody else, whatever their app grants say: not a friend, not
-- a member someone ticked Finance for, not the old shared sign-in. Nano
-- through her own policies below, only on her own or acting for an owner:
-- she reads everything, adds accounts, transactions, balances and alerts,
-- sets categories and corrects her own rows. She never deletes.
--
-- Her change log (nano_changes) keeps ids and stamps for Finance rows, never
-- the money in them; a friend's request can't read those either, nor
-- anyone's Finance questions in nano_asks.
--
-- Safe to run more than once. Run it after 031_nano_pairing.sql.
--
-- It also replaces parts of 029_nano.sql with Finance added: nano_tables()
-- (the list of every app table Nano works in), nano_reach() (Finance is
-- never reached for a friend), nano_undo() (Finance's undo rules), and the
-- read policies on nano_changes, nano_asks and nano_approvals. If 029 is ever
-- run again, run this file again after it (and 033 after that).
--
-- Nothing personal goes in this file: the repository is public.

-- ---------------------------------------------------------------------------
-- 1. What a text column may hold
-- ---------------------------------------------------------------------------

/*
  The digits in a piece of text, whatever script or style they're written
  in, as plain 0-9, and nothing else: NFKC folds full-width, superscript,
  circled and mathematical digits into 0-9, and translate() maps every other
  script's decimal digits (Arabic-Indic, Persian, Devanagari, Bengali, Thai
  and the rest of Unicode's decimal digit sets, to Unicode 17) and the 69
  characters that have a digit value without being decimal digits and that
  NFKC leaves alone (Ethiopic, double-circled, dingbat circled, Kharoshthi,
  Rumi, Brahmi and a few others; Unicode 15.1). Built here from code points,
  so no script's digits are written into this file. The app counts digits
  the same way (src/apps/finance/digits.ts, checked against this list).
*/
do $fin$
declare
  starts int[] := array[
    x'0660'::int, x'06F0'::int, x'07C0'::int, x'0966'::int, x'09E6'::int, x'0A66'::int, x'0AE6'::int,
    x'0B66'::int, x'0BE6'::int, x'0C66'::int, x'0CE6'::int, x'0D66'::int, x'0DE6'::int, x'0E50'::int,
    x'0ED0'::int, x'0F20'::int, x'1040'::int, x'1090'::int, x'17E0'::int, x'1810'::int, x'1946'::int,
    x'19D0'::int, x'1A80'::int, x'1A90'::int, x'1B50'::int, x'1BB0'::int, x'1C40'::int, x'1C50'::int,
    x'A620'::int, x'A8D0'::int, x'A900'::int, x'A9D0'::int, x'A9F0'::int, x'AA50'::int, x'ABF0'::int,
    x'FF10'::int, x'104A0'::int, x'10D30'::int, x'11066'::int, x'110F0'::int, x'11136'::int,
    x'111D0'::int, x'112F0'::int, x'11450'::int, x'114D0'::int, x'11650'::int, x'116C0'::int,
    x'11730'::int, x'118E0'::int, x'11950'::int, x'11C50'::int, x'11D50'::int, x'11DA0'::int,
    x'11F50'::int, x'16A60'::int, x'16AC0'::int, x'16B50'::int, x'1D7CE'::int, x'1D7D8'::int,
    x'1D7E2'::int, x'1D7EC'::int, x'1D7F6'::int, x'1E140'::int, x'1E2F0'::int, x'1E4F0'::int,
    x'1E950'::int, x'1FBF0'::int,
    -- Added in Unicode 16 and 17 (Garay, Myanmar Pa-O and Eastern Pwo Karen, Sunuwar,
    -- Tolong Siki, Gurung Khema, Kirat Rai, outlined digits, Ol Onal).
    x'10D40'::int, x'116D0'::int, x'116DA'::int, x'11BF0'::int, x'11DE0'::int, x'16130'::int,
    x'16D70'::int, x'1CCF0'::int, x'1E5F1'::int];
  -- Digit-valued but not decimal, and not folded by NFKC: first code point, its value, how many.
  others int[] := array[
    x'1369'::int, 1, 9,  x'19DA'::int, 1, 1,  x'24F5'::int, 1, 9,  x'24FF'::int, 0, 1,
    x'2776'::int, 1, 9,  x'2780'::int, 1, 9,  x'278A'::int, 1, 9,  x'10A40'::int, 1, 4,
    x'10E60'::int, 1, 9,  x'11052'::int, 1, 9];
  src text := '';
  dst text := '';
  b int;
begin
  foreach b in array starts loop
    for i in 0 .. 9 loop
      src := src || chr(b + i);
      dst := dst || i::text;
    end loop;
  end loop;
  for k in 0 .. array_length(others, 1) / 3 - 1 loop
    for i in 0 .. others[3 * k + 3] - 1 loop
      src := src || chr(others[3 * k + 1] + i);
      dst := dst || (others[3 * k + 2] + i)::text;
    end loop;
  end loop;
  execute format($f$
    create or replace function fin_digits(t text) returns text
    language sql immutable set search_path = public as $body$
      select regexp_replace(translate(normalize(coalesce(t, ''), NFKC), %L, %L), '[^0-9]', '', 'g')
    $body$ $f$, src, dst);
end $fin$;

/*
  No more than seven digits in all, counted across the whole text in any
  script, however they're spaced, punctuated or broken up with letters: a
  card number, an account number and a routing number all fail, whole or in
  pieces; "Store 0042", "••4417" and "Dec 14" pass.
*/
create or replace function fin_no_long_numbers(t text) returns boolean
language sql immutable set search_path = public as $$
  select length(fin_digits(t)) < 8
$$;

/*
  One short line: at most `max_len` characters, no control characters (line
  breaks, tabs, vertical tabs, form feeds) or Unicode line and paragraph
  separators, and few digits.
*/
create or replace function fin_short_line(t text, max_len integer) returns boolean
language sql immutable set search_path = public as $$
  select t is null or (length(t) <= max_len and t !~ E'[[:cntrl:]\u0085\u2028\u2029]' and fin_no_long_numbers(t))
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
  -- SHA-256 (hex) of whatever reference was sent: fin_guard hashes it on the
  -- way in, so a raw value can never be stored here.
  source_ref    text not null check (source_ref ~ '^[0-9a-f]{64}$'),
  created_by    uuid references profiles(id) on delete set null,
  updated_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- The idempotency rule: one email is one transaction per account.
  constraint fin_transactions_once unique (account_id, source_ref),
  -- Few digits across the merchant and the note together: a number split
  -- between the two is still one number.
  constraint fin_transactions_text_digits check (fin_no_long_numbers(merchant || ' ' || coalesce(description, '')))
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
  threshold_cents  bigint check (threshold_cents is null or threshold_cents between 0 and 10000000),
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

    an owner   the account's nickname and hidden; a transaction's category
               (even to none: then it stays theirs); the settings
    Nano       an account's balance (only ever forward in time); a
               category nobody in the household has set; and on rows she
               added herself, the facts she might have misread
    nobody     ids, where a row came from, who made it, or when

  Also, for everyone, a session or none:
    - no date more than a day ahead (balance_at, posted_at, as_of): one
      misread date would otherwise freeze a balance for good;
    - a transaction's source_ref is stored as the SHA-256 of what was sent,
      so whatever Nano sends, no raw value is ever kept.

  A change from the SQL editor (no session) is maintenance and passes the
  column rules. So does the database's own follow-on update when a profile
  is deleted (its id set to null in the *_by columns). Rows made by the
  alert triggers below belong to nobody.
*/
create or replace function fin_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  me       uuid := fin_actor();
  is_nano  boolean := nano_id() is not null;
  allowed  text[] := array['updated_at', 'updated_by'];
  by_cols  constant text[] := array['created_by', 'updated_by', 'category_by'];
  ahead    constant timestamptz := now() + interval '1 day';
  n        jsonb := to_jsonb(new);
  mine     boolean;
begin
  -- Dates: nothing more than a day ahead, on the way in or when changed.
  if (n ->> 'balance_at')::timestamptz > ahead
     and (tg_op = 'INSERT' or (n ->> 'balance_at') is distinct from (to_jsonb(old) ->> 'balance_at')) then
    raise exception 'finance: a balance dated % is more than a day ahead; check the date', n ->> 'balance_at';
  end if;
  if (n ->> 'posted_at')::timestamptz > ahead
     and (tg_op = 'INSERT' or (n ->> 'posted_at') is distinct from (to_jsonb(old) ->> 'posted_at')) then
    raise exception 'finance: a transaction dated % is more than a day ahead; check the date', n ->> 'posted_at';
  end if;
  if (n ->> 'as_of')::timestamptz > ahead
     and (tg_op = 'INSERT' or (n ->> 'as_of') is distinct from (to_jsonb(old) ->> 'as_of')) then
    raise exception 'finance: an alert dated % is more than a day ahead; check the date', n ->> 'as_of';
  end if;

  if tg_op = 'INSERT' then
    if tg_table_name <> 'fin_settings' then
      new.created_by := case when pg_trigger_depth() > 1 then null else coalesce(me, new.created_by) end;
      new.created_at := now();
    end if;
    new.updated_by := case when pg_trigger_depth() > 1 then null else coalesce(me, new.updated_by) end;
    new.updated_at := now();
    if tg_table_name = 'fin_transactions' then
      new.category_by := case when new.category is null then null else new.created_by end;
      if new.source_ref is null or length(new.source_ref) not between 1 and 200 or new.source_ref ~ '[[:cntrl:]]' then
        raise exception 'finance: source_ref is the email''s id (one line, up to 200 characters)';
      end if;
      new.source_ref := encode(sha256(convert_to(new.source_ref, 'UTF8')), 'hex');
    end if;
    return new;
  end if;

  -- A deleted profile's id set to null by the database itself, nothing else.
  if pg_trigger_depth() > 1
     and (n - by_cols) = (to_jsonb(old) - by_cols)
     and not exists (select 1 from unnest(by_cols) k
                      where n -> k is distinct from to_jsonb(old) -> k and n -> k <> 'null'::jsonb) then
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
      -- An owner's choice is theirs, even "none"; Nano clearing her own leaves it open.
      new.category_by := case when is_nano and new.category is null then null else me end;
    else
      new.category_by := old.category_by;
    end if;

  elsif tg_table_name = 'fin_alerts' then
    mine := old.created_by is not distinct from nano_id();
    if is_nano and mine then allowed := allowed || array['note']; end if;
  end if;

  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'finance: % can''t be changed that way here', tg_table_name
      using hint = case when is_nano then 'see docs/finance-contract.md' else 'owners change nicknames, categories and the alert lines' end;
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
  An owner, signed in as themselves: Finance is Avi's and Jackie's, whatever
  the app grants say. Not a member or guest someone ticked Finance for, not
  the old shared sign-in (it belongs to nobody), not a switched-off owner,
  and not Nano (her reach is section 6).
*/
create or replace function fin_member() returns boolean
language sql stable security definer set search_path = public as $$
  select is_owner()
$$;

alter table fin_settings enable row level security;
alter table fin_accounts enable row level security;
alter table fin_transactions enable row level security;
alter table fin_alerts enable row level security;
alter table fin_alert_seen enable row level security;

-- The publishable key on its own reaches none of it. Signed-in sessions keep
-- only what the policies below can use: no TRUNCATE (row-level security
-- doesn't cover it), no REFERENCES or TRIGGER, and DELETE only on seen marks.
revoke all on fin_settings, fin_accounts, fin_transactions, fin_alerts, fin_alert_seen from anon;
revoke truncate, references, trigger on fin_settings, fin_accounts, fin_transactions, fin_alerts, fin_alert_seen from authenticated;
revoke delete on fin_settings, fin_accounts, fin_transactions, fin_alerts from authenticated;
revoke insert on fin_settings from authenticated;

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

-- Read: everything, for an owner. Seen marks: their own.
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
  Nano, on her own or acting for an owner. Finance never answers anyone
  else's request, whatever nano_reach() says: the check is here, so
  re-running 029 (which would put nano_reach() back without Finance in it)
  can't open Finance to a friend's request.
*/
create or replace function fin_nano_ok() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  who uuid;
begin
  if nano_id() is null then return false; end if;
  who := nano_acting_for();
  return who is null
      or exists (select 1 from profiles p where p.id = who and p.role = 'owner' and p.is_active);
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
                      using ((select fin_nano_ok()))', t);
  end loop;
  foreach t in array array['fin_accounts', 'fin_transactions', 'fin_alerts'] loop
    execute format('create policy nano_insert on %I for insert to authenticated
                      with check ((select fin_nano_ok()))', t);
    execute format('create policy nano_update on %I for update to authenticated
                      using ((select fin_nano_ok())) with check ((select fin_nano_ok()))', t);
  end loop;
end $$;

/*
  Her change log for Finance: what she did, to which row, when and for whom,
  but not the money. Each entry keeps the row's id and updated_at (enough to
  tell whether anyone has changed it since), and, when all she changed was a
  transaction's category, the category before and after, so an owner can
  undo it. Amounts, balances, merchants, notes and last 4s never reach
  nano_changes. Otherwise the same as 029's nano_audit().
*/
create or replace function fin_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  pk    text := tg_argv[0];
  keep  text[] := array[pk, 'updated_at'];
  cat   constant text[] := array['category', 'category_by', 'updated_at', 'updated_by'];
  b     jsonb;
  a     jsonb;
  ask   uuid;
begin
  if nano_id() is null then return null; end if;
  if tg_table_name = 'fin_transactions' and tg_op = 'UPDATE'
     and (to_jsonb(new) - cat) = (to_jsonb(old) - cat)
     and (to_jsonb(new) ->> 'category') is distinct from (to_jsonb(old) ->> 'category') then
    keep := keep || array['category', 'category_by'];
  end if;
  if tg_op <> 'INSERT' then
    select jsonb_object_agg(e.key, e.value) into b from jsonb_each(to_jsonb(old)) e where e.key = any(keep);
  end if;
  if tg_op <> 'DELETE' then
    select jsonb_object_agg(e.key, e.value) into a from jsonb_each(to_jsonb(new)) e where e.key = any(keep);
  end if;
  begin
    ask := nano_header('x-nano-ask')::uuid;
  exception when invalid_text_representation then
    ask := null;
  end;
  insert into nano_changes (table_name, row_key, op, before, after, acting_for, ask_id)
  values (tg_table_name, coalesce(a, b) ->> pk, lower(tg_op), b, a, nano_acting_for(), ask);
  return null;
end $$;

-- Her change log (ids only, above), the refusals and the dry run, as on
-- every other app table (029, section 5).
do $$
declare
  t  text;
  pk text;
begin
  foreach t in array array['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen'] loop
    pk := case when t = 'fin_settings' then 'singleton' else 'id' end;
    execute format('drop trigger if exists nano_audit on %I', t);
    execute format('drop trigger if exists fin_audit on %I', t);
    execute format('create trigger fin_audit after insert or update or delete on %I
                      for each row execute function fin_audit(%L)', t, pk);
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

/*
  029's nano_undo(), with Finance's rules:

  - Finance entries carry ids, not rows (fin_audit), so "is it still as she
    left it?" compares the stamps that were kept (containment) instead of
    the whole row. Every other app compares the whole row, exactly as before.
  - In Finance only two things can be undone: her insert of a row (an owner
    removes it; Nano can't, fin_no_nano_delete), and her change of a
    transaction's category (an owner, or Nano on her own or for an owner,
    puts it back). fin_guard records whoever did the undo as having set the
    category: an owner's undo makes it that owner's choice, which Nano can't
    change from then on; Nano's own undo leaves it hers, or open if the
    category put back is none. Balances only move forward: undoing a
    balance, or any other Finance change, is refused rather than marked
    undone while nothing changes.
*/
create or replace function nano_undo(change_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c    nano_changes;
  me   uuid := current_profile_id();
  pk   text;
  cur  jsonb;
  cols text;
  who  uuid;
  fin  boolean;
  same boolean;
begin
  select * into c from nano_changes where id = change_id for update;
  if c.id is null then raise exception 'nano: no such change'; end if;
  if c.undone_at is not null then raise exception 'nano: that change was already undone'; end if;

  if nano_id() is not null then
    who := nano_acting_for();
    if not (who is null
            or who = c.acting_for
            or (select role from profiles where id = who) = 'owner') then
      raise exception 'nano: that change wasn''t made for the person asking';
    end if;
  elsif not (is_owner() or (me is not null and c.acting_for = me)) then
    raise exception 'nano: only Avi, Jackie or the person it was for can undo that';
  end if;

  fin := c.table_name like 'fin\_%';
  if fin then
    if c.op = 'update' and not (c.table_name = 'fin_transactions' and c.before ? 'category' and c.after ? 'category') then
      raise exception 'nano: in Finance only her category changes can be undone; balances only move forward';
    end if;
    if c.op = 'delete' then
      raise exception 'nano: Finance rows are never deleted, so there is nothing to put back';
    end if;
  end if;

  select a.attname into pk
    from pg_index i
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
   where i.indrelid = format('public.%I', c.table_name)::regclass and i.indisprimary
   limit 1;

  execute format('select to_jsonb(t) from %I t where t.%I::text = $1', c.table_name, pk)
     into cur using c.row_key;
  same := case when fin then cur @> c.after else cur is not distinct from c.after end;

  if c.op = 'insert' then
    if cur is null then raise exception 'nano: it''s already gone'; end if;
    if not same then raise exception 'nano: someone has changed it since, so it was left alone'; end if;
    execute format('delete from %I t where t.%I::text = $1', c.table_name, pk) using c.row_key;
  elsif c.op = 'update' then
    if cur is null then raise exception 'nano: it has been deleted since'; end if;
    if not same then raise exception 'nano: someone has changed it since, so it was left alone'; end if;
    select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(c.before) k;
    execute format('update %I t set (%s) = (select %s from jsonb_populate_record(null::%I, $1)) where t.%I::text = $2',
                   c.table_name, cols, cols, c.table_name, pk)
      using c.before, c.row_key;
  else
    if cur is not null then raise exception 'nano: it''s back already'; end if;
    execute format('insert into %I select * from jsonb_populate_record(null::%I, $1)', c.table_name, c.table_name)
      using c.before;
  end if;

  update nano_changes set undone_at = now(), undone_by = coalesce(me, nano_id()) where id = change_id;
end $$;

/*
  029's read policies on her change log, her requests and her approvals,
  closed for Finance (B1 in the Dec 14 review, M1 and L3 in the Dec 16
  re-review):
  - a friend's request, or a member's own view, never reads a Finance entry
    in nano_changes;
  - Nano acting for anyone who isn't an owner reads and answers only that
    person's own requests in nano_asks, whatever app they came from, and none
    from Finance. An owner's question asked from Things or Meals, and her
    answer, can carry money too. On her own or for an owner she reads all;
  - the same for her approval requests (nano_approvals): their summaries are
    in her own words and can name amounts. Acting for a non-owner she reads
    only that person's own, and approvals are only ever for an owner, so in
    practice none;
  - only an owner can ask a question from Finance in the first place.
*/
drop policy if exists nano_changes_read on nano_changes;
create policy nano_changes_read on nano_changes for select to authenticated
  using (is_owner()
         or (acting_for = current_profile_id() and table_name not like 'fin\_%')
         or ((select nano_id()) is not null and (table_name not like 'fin\_%' or (select fin_nano_ok()))));

drop policy if exists nano_asks_read on nano_asks;
drop policy if exists nano_asks_insert on nano_asks;
drop policy if exists nano_asks_update on nano_asks;
create policy nano_asks_read on nano_asks for select to authenticated
  using (asked_by = current_profile_id()
         or ((select nano_id()) is not null
             and ((select fin_nano_ok()) or (app_id <> 'finance' and asked_by = (select nano_acting_for())))));
create policy nano_asks_insert on nano_asks for insert to authenticated
  with check (asked_by = current_profile_id() and status = 'waiting' and answer is null
              and (app_id <> 'finance' or is_owner()));
create policy nano_asks_update on nano_asks for update to authenticated
  using (asked_by = current_profile_id()
         or ((select nano_id()) is not null
             and ((select fin_nano_ok()) or (app_id <> 'finance' and asked_by = (select nano_acting_for())))))
  with check (asked_by = current_profile_id()
              or ((select nano_id()) is not null
                  and ((select fin_nano_ok()) or (app_id <> 'finance' and asked_by = (select nano_acting_for())))));

-- L3: her approvals, the same way (029 let her read and cancel them all, whoever she acted for).
drop policy if exists nano_approvals_read on nano_approvals;
drop policy if exists nano_approvals_cancel on nano_approvals;
create policy nano_approvals_read on nano_approvals for select to authenticated
  using (is_owner()
         or ((select nano_id()) is not null and ((select fin_nano_ok()) or asked_for = (select nano_acting_for()))));
create policy nano_approvals_cancel on nano_approvals for update to authenticated
  using ((is_owner()
          or ((select nano_id()) is not null and ((select fin_nano_ok()) or asked_for = (select nano_acting_for()))))
         and status = 'waiting')
  with check (status = 'cancelled');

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
revoke execute on function fin_audit() from public, anon, authenticated;

-- RLS helpers and the checks the tables use: signed-in only (a CHECK runs
-- with the writer's own right to call it).
revoke execute on function fin_member() from public, anon;
revoke execute on function fin_actor() from public, anon;
revoke execute on function fin_nano_ok() from public, anon;
revoke execute on function fin_digits(text) from public, anon;
revoke execute on function fin_no_long_numbers(text) from public, anon;
revoke execute on function fin_short_line(text, integer) from public, anon;
grant execute on function fin_member(), fin_actor(), fin_nano_ok(), fin_digits(text), fin_no_long_numbers(text),
  fin_short_line(text, integer) to authenticated, service_role;
-- nano_tables() is redefined above; the publishable key has no use for it.
revoke execute on function nano_tables() from public, anon;
grant execute on function nano_tables() to authenticated, service_role;

comment on table fin_accounts is 'Finance: the household''s Chase and TD accounts. Last 4 digits only; balance as the bank states it. Written by Nano from alert emails (docs/finance-contract.md).';
comment on table fin_transactions is 'Finance: every transaction, signed (negative is money out). source_ref is stored as the SHA-256 of the reference Nano sends (the email''s id), unique per account; never the email.';
comment on table fin_alerts is 'Finance: charges over the line and low or overdrawn balances (raised by triggers), and Nano''s unusual flags.';
comment on table fin_alert_seen is 'Finance: which member has seen which alert. Each member reads and writes only their own.';
comment on table fin_settings is 'Finance: the alert lines. Changed by the owners; read by Nano.';
