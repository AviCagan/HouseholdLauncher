-- Household Launcher — the old shared sign-in can't make itself anyone
--
-- 029 lets the old shared sign-in (the one account behind the four-digit
-- PIN, linked to no profile) write profiles while its hatch is open
-- (household_settings.legacy_auth_enabled). That was for the bootstrap, so
-- the first owner could be set up before anyone had a code of their own.
-- It also meant that, with the hatch open, it could insert a profile for
-- itself with role 'owner' and from then on read everything an owner reads,
-- Finance included (the Dec 14 Finance review, B2).
--
-- The hatch is closed on the household's project (checked Dec 14,
-- read-only). This file covers writes made directly to the table, through
-- the API, and holds for them even if the hatch were reopened:
--
--   - only an owner, signed in as themselves, inserts or deletes profiles;
--   - the shared sign-in may still update the cosmetic parts of a profile
--     (name, emoji, photo, colour), as Settings has always let it;
--   - nobody but an owner changes who a profile is or what it reaches: its
--     id, role, auth_user_id, is_active, slug or owe_name (which decides the
--     Owe & Owed rows Nano answers a friend about).
--
-- What this file can't cover: the household function (and the SQL editor)
-- write as the service role, with no session, so these rules don't apply to
-- them. The function holds the same line itself since the Dec 16 change to
-- supabase/functions/household/index.ts: the shared sign-in is nobody
-- there, may only ask who it is, and can never add a person, set a code or
-- change a role or a grant. That change is deployed separately (supabase
-- functions deploy household), and must be deployed with this file.
--
-- Safe to run more than once. Run it after 032_finance.sql. It replaces
-- 029's profiles_write policy, so if 029 is ever run again, run this file
-- again after it (and after 032).
--
-- Nothing personal goes in this file: the repository is public.

drop policy if exists profiles_write on profiles;
drop policy if exists profiles_legacy_update on profiles;

-- Owners: everything, as before.
create policy profiles_write on profiles for all to authenticated
  using (is_owner()) with check (is_owner());

-- The shared sign-in, while its hatch is open: updates only (no inserts,
-- no deletes), and the guard below keeps it to the cosmetic columns.
create policy profiles_legacy_update on profiles for update to authenticated
  using (legacy_session_ok()) with check (legacy_session_ok());

create or replace function profiles_identity_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_owner() then return new; end if;
  if new.id is distinct from old.id
     or new.role is distinct from old.role
     or new.auth_user_id is distinct from old.auth_user_id
     or new.is_active is distinct from old.is_active
     or new.slug is distinct from old.slug
     or new.owe_name is distinct from old.owe_name then
    raise exception 'Only an owner, signed in as themselves, can change who someone is';
  end if;
  return new;
end $$;

drop trigger if exists profiles_identity_guard on profiles;
create trigger profiles_identity_guard before update on profiles
  for each row execute function profiles_identity_guard();

revoke execute on function profiles_identity_guard() from public, anon, authenticated;

comment on policy profiles_legacy_update on profiles is
  'The old shared sign-in, while its hatch is open: cosmetic updates only (profiles_identity_guard). No inserts or deletes.';
