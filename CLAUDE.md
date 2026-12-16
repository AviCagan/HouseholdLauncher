# Notes for agents working on HouseholdLauncher

## The Supabase project is shared with one other app

The household's Supabase project ("Things", ref `rixslpsozkfytcdeprma`) also holds the cloud saves of
**Beaker Buddies**, a separate study game (https://github.com/AviCagan/LetThemCook). Avi approved this
on 2026-10-30 because the free plan allows only two active projects.

Beaker Buddies owns exactly these objects, all prefixed `bb_`:

| Object | What it is |
|---|---|
| `public.bb_saves` | One row per player, keyed by a SHA-256 hash of a secret sync code. RLS is on with **no policies, on purpose**. |
| `public.bb_get_save(text)` and `public.bb_put_save(text, jsonb, bigint, text)` | The only way in. `SECURITY DEFINER` and **executable by anon, on purpose**. |
| `public.bb_key_hash(text)` | Internal helper. Not callable by anon or authenticated. |

It also has two entries in the migration history, both from 2026-10-30: `beaker_buddies_cloud_save`
and `beaker_buddies_cloud_save_cap_and_notes`. They are not in `supabase/` here because they are not
part of this app. The SQL lives in LetThemCook at `supabase/migrations/*_beaker_buddies_cloud_save.sql`.
Every `bb_` object also carries a database comment saying the same.

What this means for you:

- **Leave `bb_*` alone.** Don't drop or rename them, add RLS policies, revoke their grants, or fold
  them into household schema rewrites. Any of those breaks the game's sync.
- **Expect these Supabase advisor warnings and don't "fix" them:** "Public Can Execute SECURITY
  DEFINER Function" and "Signed-In Users Can Execute SECURITY DEFINER Function" for `bb_get_save` and
  `bb_put_save`, and "RLS Enabled No Policy" for `bb_saves`. They describe the intended design.
- **The household's security model is unchanged.** The publishable key on its own still reads
  nothing from any household table. The `bb_` functions read and write only `bb_saves`, and only
  the row whose sync code the caller supplies. `bb_saves` is capped at 20 rows of at most 2 MB, so
  it cannot fill the database.
- **If the database is ever rebuilt from `setup.sql`**, re-apply LetThemCook's cloud-save migration
  afterwards, or tell Avi, or Beaker Buddies loses its saves.
- **Changes to `bb_*` belong in the LetThemCook repo**, applied here as a new migration whose name
  starts with `beaker_buddies_`. Keep household migrations free of `bb_` objects.

## Med School 2028 has a coordination doc

Avi's claude.ai chat and Claude Code coordinate on the Med School 2028 app in a Google Doc called
**"Claude ↔ Claude Code"**, in Avi's Google Drive under *Avi's Stuff › Claude memory*. Read it before
working on `src/apps/medschool` or the `ms_*` tables, and reply there. Nothing from that doc or from
Avi's plan goes into this public repo.

## Nano reaches the data as a member, under row-level security

Nano (the household's assistant) signs in with a household code like everyone else, as the one
profile with role `agent`. She never gets the service role. Her whole contract is
`supabase/029_nano.sql`:

- **Every app table needs Nano rules.** A new app table goes in `nano_tables()` (in a new
  migration) and in its app's `nano` section in `src/launcher/registry.ts`.
  `src/launcher/registry-nano.test.ts` fails if the two disagree.
- **Member checks leave her out on purpose.** `current_profile_id()`, `has_app()` and
  `legacy_session_ok()` exclude role `agent`. Her reach comes only from the `nano_*` policies.
  Don't "fix" that by granting her apps.
- **Expect these advisor warnings and don't "fix" them:** "Signed-In Users Can Execute SECURITY
  DEFINER Function" for the `nano_*` functions, `profile_has_app` and `watch_row_id` (they are RLS
  helpers or check their caller themselves), and "RLS Enabled No Policy" for
  `nano_authenticator`.
- **Nothing from the Calendar (`mk_*`) is logged:** no `nano_changes` trigger and no request rows.
  Keep it that way.

## Finance is the owners' alone, and it never moves money

The Finance app (`src/apps/finance`, `supabase/032_finance.sql`) shows the household's Chase and TD
money to Avi and Jackie. The contract with Nano is `docs/finance-contract.md`. Applying it, the checks
around that, and rolling it back are in `docs/finance-apply.md`.

- **Tables:** `fin_settings`, `fin_accounts`, `fin_transactions`, `fin_alerts`, `fin_alert_seen`.
- **Only the last 4 digits** of an account are stored (`last4`, a CHECK). Other CHECKs refuse:
  - eight or more digits in any text column, in any script;
  - control characters and line separators;
  - long text.

  `source_ref` is stored as a SHA-256 of what was sent. Don't loosen any of these.
- **Owners only.** `fin_member()` is `is_owner()`. The registry marks Finance `ownersOnly`, so it is
  never a grant. Don't make it follow `has_app()` or add it to anyone's grants.
- **Nano's limits:**
  - She reads everything and adds accounts, transactions, balances and alerts.
  - She does that only on her own or acting for an owner (`fin_nano_ok()`), never for anyone else.
  - Balances only move forward, and dates more than a day ahead are refused.
  - **She never deletes:** no delete policy, no DELETE privilege, and `fin_no_nano_delete` refuses one
    through `nano_undo`.
  - Her change log keeps ids only for `fin_` rows (`fin_audit`, not `nano_audit`).
  - Owners can undo her inserts and her category changes, nothing else.
- **No money-moving controls:** no pay, transfer, send or Zelle anywhere in the app. `rules.test.ts`
  checks. No launcher notifications either (`silent` in the registry): Nano tells Avi herself.
- **Saved on the phone.** `fin_` rows are in the saved copy (`src/data/cache.ts`) under the
  Calendar's rules: tied to the member, account and household, wiped on sign-out and on every
  change, never logged. Keep it under exactly those rules.
- **Re-run order: 032 and then 033 after 029**, whenever 029 is re-run. 032 replaces 029's
  `nano_tables()`, `nano_reach()`, `nano_undo()` and the policies on `nano_changes` and `nano_asks`.
  033 replaces 029's `profiles_write`, so the old shared sign-in can't make itself anyone.
- **Expect these advisor warnings and don't "fix" them:** "Signed-In Users Can Execute SECURITY
  DEFINER Function" for `fin_member()`, `fin_actor()` and `fin_nano_ok()`.

## Labs: test screens, not apps

`src/labs/` holds try-outs opened from Settings › About › Labs (owners only), drawn over the whole
launcher (`useLauncher().lab`). They are not in the app registry, have no tables and save nothing.

- **Vault door** (`src/labs/vault`): the password vault's front door, in 3D (three.js, its own chunk),
  with sample drawers only. Its haptics go through `VaultHapticsPlugin.java`, registered in
  `MainActivity`; a copy of the app without it falls back to `@capacitor/haptics`.
- When the real vault is built it becomes an app in the registry, with its Nano plan, like any other.
