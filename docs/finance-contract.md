# Finance: the contract with Nano

Finance shows the household's Chase and TD accounts: balances, every transaction, and alerts. It
**shows money and never moves any**. Nothing in the app, the database or this contract can pay,
transfer or send.

Nano fills it in. She reads the bank alert emails in the household's "Bank alerts" Gmail label and
writes what they say into five tables. Her side is built later, in her own repository. This file is
the database's side of the agreement: what she writes, how she writes it, and what is refused.

The tables are made by `supabase/032_finance.sql`. **That migration is in this repository but has not
been applied to the live project yet.** Apply it after `031_nano_pairing.sql`. It redefines
`nano_tables()` and `nano_reach()` from `029_nano.sql`, so if 029 is ever run again, run 032 again
after it.

---

## How she connects

She uses the same contract as every other app (`029_nano.sql`):

- She signs in with her household code as the one profile with role `agent`, under row-level
  security. She never uses the service role.
- **Importing emails: she acts on her own.** She sends no `x-nano-for` or `x-nano-ask` header.
- **Answering Avi or Jackie: she acts for them** (`x-nano-for` or `x-nano-ask`). She reaches
  everything either way.
- **A friend's request never reaches Finance.** Their reads come back empty and their writes are
  refused. This holds even for a member who has been granted the app.
- Every write she makes is logged in `nano_changes`. Avi or Jackie can undo an insert of hers from
  there.
- The dry run works here too: `x-nano-dry-run` checks the write in full and keeps nothing (SQLSTATE
  `NANOD`).

---

## The tables, and the columns she fills

The database fills `id` (where she doesn't), `created_by`, `updated_by`, `created_at`, `updated_at`
and `category_by` itself. Don't send them; anything sent for them is overwritten.

### `fin_accounts`: one row per account

| Column | What she puts there |
|---|---|
| `institution` | `'chase'` or `'td'` |
| `kind` | `'checking'`, `'savings'` or `'credit_card'` |
| `nickname` | Set once, on insert: a plain default such as `Chase checking`. Up to 30 characters. After that it belongs to Avi and Jackie; she never changes it. |
| `last4` | **Exactly the last four digits**, e.g. `'0000'`. Nothing else is accepted. |
| `balance_cents` | The balance as the bank states it, in cents. For a card, that is **what is owed**, as a positive number. |
| `balance_at` | When that balance was true: the time the email gives, else the email's own date. |

- **Unique on `(institution, kind, last4)`.** Find the account by those three. If it isn't there,
  insert it with `on_conflict=institution,kind,last4` and `Prefer: resolution=ignore-duplicates`,
  then read back its `id`.
- **A newer balance is a PATCH** of `balance_cents` and `balance_at`.
- **An older one is quietly ignored.** A `balance_at` earlier than the stored one leaves the stored
  balance alone, so emails processed out of order can't roll a balance back.
- `hidden` is the members' switch for a closed account. She doesn't touch it.

### `fin_transactions`: one row per transaction

| Column | What she puts there |
|---|---|
| `account_id` | The account's id, from above. |
| `posted_at` | When it happened, from the email. |
| `amount_cents` | **Signed cents. Negative is money out**: a purchase, a withdrawal, a card charge. Positive is money in: a deposit, a refund, a card payment received. Never 0. |
| `merchant` | The name as a person would say it (`Corner Grocer`, not the raw card descriptor). Up to 60 characters. |
| `description` | Optional, a few words (`Laptop`, `Direct deposit`). Up to 120 characters. |
| `category` | Optional. One of the app's list (below) or a short name of her own: letters, spaces and `& / ' -`, up to 30 characters. |
| `source` | `'email'` |
| `source_ref` | The **SHA-256, as 64 lowercase hex characters, of the Gmail message id**. For an email that lists more than one transaction, hash `"<message id>#2"`, `"<message id>#3"` and so on for the second and later ones. |

The categories the app offers are Groceries, Dining, Shopping, Bills & utilities, Subscriptions,
Transport, Health, Home, Entertainment, Travel, Fees, Income, Transfers and Other.

**Use `Transfers` for money moved between the household's own accounts, including card
payments.** It is what keeps those moves out of "spending" and out of the big-charge alerts.

### `fin_alerts`: only her "unusual" flags

| Column | What she puts there |
|---|---|
| `kind` | `'unusual'` |
| `transaction_id` | The transaction she is flagging. The database fills `account_id` from it. For an account-level worry with no transaction, give `account_id` instead. |
| `note` | Why, in her own words, up to 140 characters (`First charge here, late at night`). |
| `as_of` | The transaction's `posted_at`, or when the thing happened. |

**The other three kinds are raised by the database, so don't insert them:**

- `large`: a money-out transaction bigger than the line (below), when it arrives. Not when its
  category on arrival is `Transfers`.
- `low_balance`: a checking or savings balance crossing under `low_balance_cents`.
- `overdrawn`: a checking or savings balance crossing under zero.

Balance alerts fire only on the way down, so a balance that stays low doesn't raise one alert per
email. There is one alert of each kind per transaction, and per account balance. If she does insert
one that is already there, she gets a unique violation, which means it is already recorded.

### `fin_settings`: read only, for her

- `alert_over_cents`: the big-charge line. **50000 ($500) to start.** A charge must be bigger than
  this: exactly $500.00 isn't over.
- `low_balance_cents`: the low-balance line, 10000 ($100) to start.
- Avi and Jackie change both from Alerts › Change. A change applies to transactions and balances
  from then on. Alerts already raised stay as they are.

### `fin_alert_seen`: read only, for her

Each member's own "seen" marks. She never writes them.

---

## The idempotency rule

- **`source_ref` is unique per account** (`unique (account_id, source_ref)`). The same email is one
  transaction per account, however many times it is read.
- Insert with `on_conflict=account_id,source_ref` and `Prefer: resolution=ignore-duplicates`, or
  treat a `23505` unique violation as "already recorded": a success.
- Accounts work the same way on `(institution, kind, last4)`, and alerts on one-per-transaction and
  one-per-balance.
- Re-reading the whole label is therefore safe. It adds nothing that is already there and rolls no
  balance back.

---

## What she may change afterwards

| Table | Any row | Rows she added herself |
|---|---|---|
| `fin_accounts` | `balance_cents`, `balance_at` (forward in time only) | also `institution`, `kind`, `last4`, to fix a misread |
| `fin_transactions` | `category`, unless a member has set it | also `posted_at`, `amount_cents`, `merchant`, `description` |
| `fin_alerts` | nothing | `note` |
| `fin_settings`, `fin_alert_seen` | nothing | – |

- **A member's category wins.** Once Avi or Jackie picks a category, she can't change it back.
- `account_id`, `source`, `source_ref`, ids and the stamps never change.
- A change outside these columns is refused with `finance: <table> can't be changed that way here`.
  It is never quietly dropped.

Members change even less:

- an account's `nickname` and `hidden`;
- a transaction's `category`;
- the two lines;
- their own seen marks.

They don't insert or delete money rows. There is no manual entry.

---

## Never

- **She never deletes.** There is no delete policy for her on any Finance table, and a trigger
  refuses a delete in her session that comes any other way (an undo included).
- **She never stores a full account number, card number or routing number.** Accounts keep `last4`
  and nothing else. **No text column accepts a run of nine or more digits**, however they are spaced
  or punctuated. Mask any long number to its last four (`••4417`), and leave out phone numbers,
  reference numbers, dates and times: `posted_at` holds the time.
- **She never stores email text.** No column takes a line break, every text column is short, and an
  email is referred to only by the hash in `source_ref`.

What the database refuses, and what each refusal means:

| Error | Means | Do |
|---|---|---|
| `23514` check violation | A long number, a line break, too long, a bad `last4`, `source_ref` not 64 hex characters, or an unknown kind or bank | Fix the value: mask, shorten, hash |
| `23505` unique violation | Already recorded | Treat it as a success |
| `42501` / "row-level security" | Acting for a friend, or a table she doesn't write | Don't retry |
| `finance: … can't be changed that way here` | A column that isn't hers to change | Leave it |

---

## For whoever applies the migration

- **Run order:** after 031. Run it again after 029 whenever 029 is re-run.
- **Expected advisor warnings:** "Signed-In Users Can Execute SECURITY DEFINER Function" for
  `fin_member()` and `fin_actor()`. They are row-level-security helpers, like the `nano_*` ones.
- **Realtime:** all five tables are in `supabase_realtime`, with `REPLICA IDENTITY FULL`, so phones
  see her rows as they land.
- **Phones:** the app keeps no Finance rows on the phone. They load live on every cold start
  (`src/data/cache.ts`).
- **Reach:** members with the finance app and a session of their own. Owners have every app; a
  friend only if an owner ticks Finance for them. The old shared sign-in, which is nobody, gets
  nothing.
- **Nothing personal goes here.** The repository is public. Examples use made-up values only.

### An example, with made-up values

```http
POST /rest/v1/fin_transactions?on_conflict=account_id,source_ref
Prefer: resolution=ignore-duplicates, return=representation

{ "account_id": "5a3e0000-0000-4000-8000-f00000000003",
  "posted_at": "2026-12-13T19:21:00-05:00",
  "amount_cents": -124000,
  "merchant": "ElectroWorld",
  "category": "Shopping",
  "source": "email",
  "source_ref": "9f2c…(64 hex characters)…e1" }
```

```http
PATCH /rest/v1/fin_accounts?id=eq.5a3e0000-0000-4000-8000-f00000000003

{ "balance_cents": 148610, "balance_at": "2026-12-13T19:22:00-05:00" }
```
