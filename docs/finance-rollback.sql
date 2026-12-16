-- Undo supabase/033_profiles_hardening.sql and supabase/032_finance.sql.
--
-- Run as one transaction, in the SQL editor (no session), only if Finance
-- has to come out again. It deletes every Finance row: export first if any
-- of it matters. What it puts back is copied from 029_nano.sql, so the
-- household is exactly as it was before 032 and 033.
--
-- Verified on a scratch Postgres 16 (Dec 14): after 032 and 033 and then
-- this file, the schema dump matches the one from before 032 exactly.
-- After running it, the Finance entries in nano_changes are orphans
-- (their tables are gone); delete them if you like:
--   delete from nano_changes where table_name like 'fin\_%';

begin;

-- 033: profiles as 029 left them.
drop trigger if exists profiles_identity_guard on profiles;
drop function if exists profiles_identity_guard();
drop policy if exists profiles_legacy_update on profiles;
drop policy if exists household_rw on profiles;
drop policy if exists profiles_read on profiles;
drop policy if exists profiles_write on profiles;
create policy profiles_read on profiles for select to authenticated using (household_access());
create policy profiles_write on profiles for all to authenticated
  using (is_owner() or legacy_session_ok()) with check (is_owner() or legacy_session_ok());

-- 032 replaced these parts of 029; here they are as 029 has them (first,
-- because 032's versions of the policies use fin_nano_ok()).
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

  if app in ('medschool', 'encyclopedia', 'activity') then return false; end if;
  if app <> 'things' and not profile_has_app(who, app) then return false; end if;
  if writing and app = 'owe' then return false; end if;
  if owners is null then return not writing; end if;
  return who = any(owners);
end $$;

create or replace function nano_tables() returns table (tbl text, app text, owners text)
language sql immutable as $$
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
    ('ms_experience_steps','medschool',    null)
$$;
alter function nano_tables() set search_path = public;
grant execute on function nano_tables() to public, anon;

create or replace function nano_undo(change_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c    nano_changes;
  me   uuid := current_profile_id();
  pk   text;
  cur  jsonb;
  cols text;
  who  uuid;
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

  select a.attname into pk
    from pg_index i
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
   where i.indrelid = format('public.%I', c.table_name)::regclass and i.indisprimary
   limit 1;

  execute format('select to_jsonb(t) from %I t where t.%I::text = $1', c.table_name, pk)
     into cur using c.row_key;

  if c.op = 'insert' then
    if cur is null then raise exception 'nano: it''s already gone'; end if;
    if cur is distinct from c.after then raise exception 'nano: someone has changed it since, so it was left alone'; end if;
    execute format('delete from %I t where t.%I::text = $1', c.table_name, pk) using c.row_key;
  elsif c.op = 'update' then
    if cur is null then raise exception 'nano: it has been deleted since'; end if;
    if cur is distinct from c.after then raise exception 'nano: someone has changed it since, so it was left alone'; end if;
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

drop policy if exists nano_changes_read on nano_changes;
create policy nano_changes_read on nano_changes for select to authenticated
  using (is_owner() or acting_for = current_profile_id() or (select nano_id()) is not null);

drop policy if exists nano_asks_read on nano_asks;
drop policy if exists nano_asks_insert on nano_asks;
drop policy if exists nano_asks_update on nano_asks;
create policy nano_asks_read on nano_asks for select to authenticated
  using (asked_by = current_profile_id() or (select nano_id()) is not null);
create policy nano_asks_insert on nano_asks for insert to authenticated
  with check (asked_by = current_profile_id() and status = 'waiting' and answer is null);
create policy nano_asks_update on nano_asks for update to authenticated
  using (asked_by = current_profile_id() or (select nano_id()) is not null)
  with check (asked_by = current_profile_id() or (select nano_id()) is not null);


drop policy if exists nano_approvals_read on nano_approvals;
drop policy if exists nano_approvals_cancel on nano_approvals;
create policy nano_approvals_read on nano_approvals for select to authenticated
  using (is_owner() or (select nano_id()) is not null);
create policy nano_approvals_cancel on nano_approvals for update to authenticated
  using ((is_owner() or (select nano_id()) is not null) and status = 'waiting')
  with check (status = 'cancelled');

-- Then 032's own: the Finance tables and functions.
drop table if exists fin_alert_seen, fin_alerts, fin_transactions, fin_accounts, fin_settings cascade;
drop function if exists fin_guard(), fin_no_nano_delete(), fin_alert_fill(), fin_alert_large(), fin_alert_balance(),
  fin_audit(), fin_member(), fin_actor(), fin_nano_ok(), fin_short_line(text, integer), fin_no_long_numbers(text),
  fin_digits(text);

commit;
