# Finance: applying it, and taking it out again

Finance needs two migrations:

- `supabase/032_finance.sql`: the Finance tables, their rules and Nano's.
- `supabase/033_profiles_hardening.sql`: stops the old shared sign-in from making itself anyone.

Neither has been applied to the live project. This is the checklist for when Avi says to, built from
the independent review of Dec 14. The contract with Nano is [`finance-contract.md`](finance-contract.md).

---

## Before applying (read-only)

Change nothing while checking these.

1. **The old shared sign-in is closed.**
   - `select legacy_auth_enabled from household_settings;` must be `false`. It was `false` on Dec 14.
   - In Supabase Auth, public sign-ups and anonymous sign-ins must be off. On Dec 14 there were no
     anonymous users.
   - If the hatch is open, close it first: Settings › General › Stop accepting the old PIN. It is
     one-way.
2. **029's functions are as 029 has them.** 032 replaces several of 029's definitions whole, so any
   hotfix made on live would be lost. Compare `pg_get_functiondef` of these with
   `supabase/029_nano.sql`:
   - `nano_reach(text, uuid[], boolean)`;
   - `nano_tables()`;
   - `nano_undo(uuid)`.

   Compare these policies too:
   - `nano_changes_read`;
   - `nano_asks_read`, `nano_asks_insert` and `nano_asks_update`;
   - `profiles_write` (033 replaces it).
3. **Nothing of Finance's exists yet.** There must be no `fin_%` tables or functions:
   `create table if not exists` would quietly keep a different shape.

## Applying

- Apply **032, then 033**, each as one migration (one transaction). Use names starting with
  `finance_`, so the migration history says what they are.
- What they touch:
  - New tables only.
  - A brief SHARE ROW EXCLUSIVE lock on `profiles` while the foreign keys are created.
  - 029's functions and policies listed above.
  - 033 replaces `profiles_write` and adds a trigger on `profiles`.
  - No existing rows change.
- **Either order works between the app and the migrations.** The app copes with a missing schema
  ("Finance isn't set up yet").

## After applying

- **The advisors** show only the expected new warnings: "Signed-In Users Can Execute SECURITY DEFINER
  Function" for `fin_member()`, `fin_actor()` and `fin_nano_ok()`. The usual `bb_*` and `nano_*`
  warnings stay.
- **Realtime:** all five `fin_` tables are in `supabase_realtime`.
- **`bb_*`:** the objects are unchanged.
- **A spot check as an owner:** Finance opens with "Nothing in the vault yet" until Nano writes.

## Re-run order

**032 and 033 must be re-run after 029** whenever 029 is re-run. 029 puts back its own versions of
the functions and policies they replace, which would quietly drop:
- the `fin_` entries in `nano_tables()`;
- Finance's undo rules;
- the Finance restrictions on the change log and requests;
- the shared sign-in's limits on profiles.

Finance's own policies don't depend on 029's lists, so they stay closed in between.

---

## Taking it out again

[`finance-rollback.sql`](finance-rollback.sql) undoes 033 and then 032, in one transaction:
1. It drops 033's trigger, function and policy, and restores 029's `profiles_write`.
2. It puts back 029's `nano_reach()`, `nano_tables()` and `nano_undo()`, and the read and write
   policies on `nano_changes` and `nano_asks`, copied from `029_nano.sql`.
3. It drops the five `fin_` tables and every `fin_` function.

- **Verified on a scratch Postgres 16 (Dec 14).** After 032, 033 and then the rollback, the schema
  dump matches the one from before 032. The only difference is the order in which one function's
  grants are listed; the grants are the same.
- **It deletes every Finance row.** Export first if any of it matters.
- **Optionally, afterwards:** `delete from nano_changes where table_name like 'fin\_%';`. Those
  entries point at tables that are gone, and undo on them would fail.
