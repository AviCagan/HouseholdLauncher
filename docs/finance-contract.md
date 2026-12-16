# Finance: the contract with Nano

Finance shows the household's Chase and TD accounts to the two owners, Avi and Jackie: balances, every
transaction, and alerts. It **shows money and never moves any**. Nothing in the app, the database or
this contract can pay, transfer or send.

Nano fills it in. She reads the bank alert emails in the household's "Bank alerts" Gmail label and
writes what they say into five tables. Her side is built later, in her own repository. This file is
the database's side of the agreement: what she writes, how she writes it, and what is refused.

The tables are made by `supabase/032_finance.sql`. `033_profiles_hardening.sql` goes with it. **Neither
has been applied to the live project yet.** How to apply them, the checks before and after, and how
to take them out again are in [`finance-apply.md`](finance-apply.md).

---

## How she connects

She uses the same contract as every other app (`029_nano.sql`):

- She signs in with her household code as the one profile with role `agent`, under row-level
  security. She never uses the service role.
- **Importing emails: she acts on her own.** She sends no `x-nano-for` or `x-nano-ask` header.
- **Answering Avi or Jackie: she acts for them** (`x-nano-for` or `x-nano-ask`). She reaches
  everything either way.
- **Acting for anyone else, she reaches nothing.** That includes a member someone granted the app.
  - Finance's rows and her own change-log entries about them come back empty, and her writes are
    refused.
  - She sees and answers **only that person's own requests**, from any app: not an owner's
    question asked from Things or Meals, whose answer may carry money.
  - Her approval requests aren't visible to her then either.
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
| `nickname` | Set once, on insert: a plain default such as `Chase checking`. Up to 30 characters, at most 7 digits. After that it belongs to Avi and Jackie; she never changes it. |
| `last4` | **Exactly the last four digits**, e.g. `'0000'`. Nothing else is accepted. |
| `balance_cents` | The balance as the bank states it, in cents. For a card, that is **what is owed**, as a positive number. |
| `balance_at` | When that balance was true: the time the email gives, else the email's own date. **Never more than a day ahead** of now. |

- **Unique on `(institution, kind, last4)`.** Find the account by those three. If it isn't there,
  insert it with `on_conflict=institution,kind,last4` and `Prefer: resolution=ignore-duplicates`,
  then read back its `id`.
- **A newer balance is a PATCH** of `balance_cents` and `balance_at`. An older one is quietly
  ignored, so emails processed out of order can't roll a balance back.
- **A date more than a day ahead is refused**, never stored. One misread date (day and month
  swapped, say) would otherwise freeze the account. Re-read the date and send it again.
- `hidden` is the owners' switch for a closed account. She doesn't touch it.

### `fin_transactions`: one row per transaction

| Column | What she puts there |
|---|---|
| `account_id` | The account's id, from above. |
| `posted_at` | When it happened, from the email. Never more than a day ahead. |
| `amount_cents` | **Signed cents. Negative is money out**: a purchase, a withdrawal, a card charge. Positive is money in: a deposit, a refund, a card payment received. Never 0. |
| `merchant` | The name as a person would say it (`Corner Grocer`, not the raw card descriptor). Up to 60 characters. |
| `description` | Optional, a few words (`Laptop`, `Direct deposit`). Up to 120 characters. |
| `category` | Optional. One of the app's list (below) or a short name of her own: letters, spaces and `& / ' -`, up to 30 characters. |
| `source` | `'email'` |
| `source_ref` | **The Gmail message id**, as is. For an email that lists more than one transaction, use `"<message id>#2"`, `"<message id>#3"` and so on for the second and later ones. One line, up to 200 characters. **The database stores only its SHA-256**, so the id itself, or anything else sent here, is never kept. |

**At most 7 digits in total across `merchant` and `description` together**:
- counted in any script and style: full-width, Arabic-Indic, superscript, circled, Ethiopic and so
  on are digits too;
- however they are spaced or broken up with letters.

So: no phone numbers, reference numbers, dates or times (`posted_at` holds the time), and no long
numbers of any kind. If a number must be mentioned, mask it to its last four (`••4417`).

The categories the app offers are Groceries, Dining, Shopping, Bills & utilities, Subscriptions,
Transport, Health, Home, Entertainment, Travel, Fees, Income, Transfers and Other.

**Use `Transfers` for money moved between the household's own accounts, including card
payments.** It is what keeps those moves out of "spending" and out of the big-charge alerts.

**Pending, then posted.** Some banks send an email when a charge is pending and another when it
posts. Record it once:
- Insert it from the first email.
- When the second arrives, correct `posted_at` and `amount_cents` on her own row; don't insert a
  second one.
- Match on the same account, a similar amount, the same merchant, and a few days' window.

### `fin_alerts`: only her "unusual" flags

| Column | What she puts there |
|---|---|
| `kind` | `'unusual'` |
| `transaction_id` | The transaction she is flagging. The database fills `account_id` from it. For an account-level worry with no transaction, give `account_id` instead. |
| `note` | Why, in her own words: up to 140 characters, at most 7 digits (`First charge here, late at night`). |
| `as_of` | The transaction's `posted_at`, or when the thing happened. Never more than a day ahead. |

**The other three kinds are raised by the database, so don't insert them:**

- `large`: a money-out transaction bigger than the line (below), when it arrives. Not when its
  category on arrival is `Transfers`. A late `Transfers` tag doesn't take the alert back: Avi's
  call, Dec 14.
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

Each owner's own "seen" marks. She never writes them.

---

## The idempotency rule

- **`source_ref` is unique per account** (`unique (account_id, source_ref)`, compared on the stored
  hash). The same email is one transaction per account, however many times it is read.
- Insert with `on_conflict=account_id,source_ref` and `Prefer: resolution=ignore-duplicates`, or
  treat a `23505` unique violation as "already recorded": a success.
- Send the same `source_ref` for the same email every time. The raw message id, or its own hash, is
  fine, as long as it never changes from one read to the next.
- Accounts work the same way on `(institution, kind, last4)`, and alerts on one-per-transaction and
  one-per-balance.
- Re-reading the whole label is therefore safe. It adds nothing that is already there and rolls no
  balance back.

---

## What she may change afterwards

| Table | Any row | Rows she added herself |
|---|---|---|
| `fin_accounts` | `balance_cents`, `balance_at` (forward in time only) | also `institution`, `kind`, `last4`, to fix a misread |
| `fin_transactions` | `category`, unless an owner has set it, or cleared it | also `posted_at`, `amount_cents`, `merchant`, `description` |
| `fin_alerts` | nothing | `note` |
| `fin_settings`, `fin_alert_seen` | nothing | – |

- **An owner's category wins**, including an owner's choice of none. Once Avi or Jackie sets or
  clears a category, she can't change it.
- `account_id`, `source`, `source_ref`, ids and the stamps never change.
- A change outside these columns is refused with `finance: <table> can't be changed that way here`.
  It is never quietly dropped.

**What can be undone.** Everything she writes is in her change log (`nano_changes`), but for Finance
it keeps **ids and stamps only, never the money**:
- An owner can undo **her insert** of a row: it goes.
- An owner can undo **her change of a category**: it goes back, and it becomes the owner's choice.
- **Balances can't be undone.** They only move forward, and the next email puts one right.
- Any other Finance undo is refused, never marked undone while nothing changes.

The owners change even less:
- an account's `nickname` and `hidden`;
- a transaction's `category`;
- the two lines;
- their own seen marks.

They don't insert or delete money rows. There is no manual entry.

---

## Never

- **She never deletes.** There is no delete policy for her on any Finance table, signed-in sessions
  have no DELETE privilege on them (only on seen marks), and a trigger refuses a delete in her
  session even through `nano_undo`.
- **She never stores a full account number, card number or routing number.** Accounts keep `last4`
  and nothing else. No text column takes eight or more digits.
- **She never stores email text.** No column takes a control character or a line or paragraph
  separator, every text column is short, and an email is referred to only by the hash the database
  makes of its id.

What the database refuses, and what each refusal means:

| Error | Means | Do |
|---|---|---|
| `23514` check violation | Too many digits, a control character, too long, a bad `last4`, an unknown kind or bank, an alert line out of range | Fix the value: mask, shorten, take the number out |
| `23505` unique violation | Already recorded | Treat it as a success |
| `42501` / "row-level security" / "permission denied" | Acting for someone who isn't an owner, a table she doesn't write, or a delete | Don't retry |
| `finance: … more than a day ahead` | A date in the future | Re-read the date |
| `finance: source_ref is the email's id …` | An empty, multi-line or overlong `source_ref` | Send the message id |
| `finance: … can't be changed that way here` | A column that isn't hers to change | Leave it |

---

## Where things stand

- **Owners only.** `fin_member()` is `is_owner()`. App grants don't open Finance to anyone, and the
  launcher never offers it as one.
- **Saved on the phone.** The owners' phones keep Finance in the launcher's saved copy, so it opens
  at once. The copy has the Calendar's protections:
  - it belongs to one member, account and household;
  - it is wiped on sign-out, a change of member or household, and at start-up with no session;
  - it is deleted when anyone else reads it, and never logged.
- **No launcher notifications.** Nano tells Avi herself.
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
  "source_ref": "<sample-message-id@mail.example>" }
```

```http
PATCH /rest/v1/fin_accounts?id=eq.5a3e0000-0000-4000-8000-f00000000003

{ "balance_cents": 148610, "balance_at": "2026-12-13T19:22:00-05:00" }
```
