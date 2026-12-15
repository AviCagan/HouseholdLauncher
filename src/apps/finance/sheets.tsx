import { useMemo, useState, type ReactNode } from 'react'
import { Sheet } from '@/components/primitives/Sheet'
import { useNanoItem } from '@/launcher/nano/context'
import { fire } from '@/lib/haptics'
import type { FinAccount, FinTransaction } from '@/data/types'
import {
  BANK,
  KIND,
  UNCATEGORIZED,
  accountTag,
  ago,
  categoryChoices,
  fullWhen,
  heldCents,
  isCategory,
  money,
  parseDollars,
} from './model'
import { renameAccount, saveLines, setCategory, setHidden } from './actions'
import { useFinUI } from './store'
import type { FinanceData } from './useFinance'
import { Caps } from './ui'

/**
 * Finance's sheets, loaded the first time one opens (FinanceApp fetches
 * this file in idle time before that). Three of them, and none moves money:
 *
 *   a transaction   what Nano read, and the category (a member's to fix)
 *   an account      its balance and when, its transactions, rename, hide
 *   the lines       the alert thresholds
 */
export function FinSheets({ data }: { data: FinanceData }) {
  const sheet = useFinUI((s) => s.sheet)
  const close = useFinUI((s) => s.close)
  const txn = sheet?.kind === 'transaction' ? data.txns.find((t) => t.id === sheet.id) : undefined
  const account = sheet?.kind === 'account' ? data.accounts.find((a) => a.id === sheet.id) : undefined

  return (
    <>
      <Sheet open={!!txn} onClose={close} title="Transaction" className="fin-sheet">
        {txn && <TransactionBody key={txn.id} txn={txn} data={data} />}
      </Sheet>
      <Sheet open={!!account} onClose={close} title="Account" className="fin-sheet">
        {account && <AccountBody key={account.id} account={account} data={data} />}
      </Sheet>
      <Sheet open={sheet?.kind === 'lines'} onClose={close} title="Alert lines" className="fin-sheet">
        {sheet?.kind === 'lines' && <LinesBody data={data} />}
      </Sheet>
    </>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0', borderBottom: '1px solid var(--fin-rule)', fontSize: 14 }}>
      <span className="fin-dim" style={{ fontWeight: 600 }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
    </div>
  )
}

function TransactionBody({ txn, data }: { txn: FinTransaction; data: FinanceData }) {
  // Which transaction, not what it says: Nano looks that up herself.
  useNanoItem({ table: 'fin_transactions', id: txn.id, title: null })
  const account = data.accounts.find((a) => a.id === txn.account_id)
  const choices = useMemo(() => categoryChoices(data.txns), [data.txns])
  const [custom, setCustom] = useState('')
  const current = txn.category
  const out = txn.amount_cents < 0

  const choose = (c: string | null) => {
    if (c === current) return
    void setCategory(txn.id, c, data.me)
  }

  return (
    <div>
      <div style={{ textAlign: 'center', padding: '4px 0 14px' }}>
        <div className={`fin-deco ${out ? '' : 'fin-in'}`} style={{ fontSize: 36, lineHeight: 1.1 }}>{money(txn.amount_cents, { sign: true })}</div>
        <div style={{ marginTop: 4, fontSize: 16, fontWeight: 700 }}>{txn.merchant}</div>
      </div>
      <Fact label="Account">{account ? `${account.nickname} ${accountTag(account)}` : 'Unknown'}</Fact>
      <Fact label="When">{fullWhen(txn.posted_at)}</Fact>
      {txn.description && <Fact label="Note">{txn.description}</Fact>}
      <Fact label="From">{account ? `A ${BANK[account.institution]} alert email` : 'A bank alert email'}</Fact>

      <div style={{ marginTop: 18 }}>
        <Caps>Category</Caps>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {choices.map((c) => (
            <button key={c} type="button" className="fin-chip" aria-pressed={current === c} onClick={() => choose(c)}>
              {c}
            </button>
          ))}
          <button type="button" className="fin-chip" aria-pressed={current === null} onClick={() => choose(null)}>
            {UNCATEGORIZED}
          </button>
        </div>
        <form
          style={{ display: 'flex', gap: 8, marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault()
            const c = custom.trim()
            if (!c) return
            void setCategory(txn.id, c, data.me).then((ok) => ok && setCustom(''))
          }}
        >
          <input
            className="fin-input"
            aria-label="Another category"
            placeholder="Another category"
            maxLength={30}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            enterKeyHint="done"
          />
          <button type="submit" className="fin-button" disabled={!custom.trim() || !isCategory(custom.trim())}>
            Set
          </button>
        </form>
        <p className="fin-dim" style={{ marginTop: 10, fontSize: 12, lineHeight: 1.4 }}>
          {txn.category_by && txn.category_by === data.me
            ? 'You set this category. Nano leaves it alone from now on.'
            : 'A category you pick here sticks: Nano never changes it back.'}
        </p>
      </div>
    </div>
  )
}

function AccountBody({ account, data }: { account: FinAccount; data: FinanceData }) {
  useNanoItem({ table: 'fin_accounts', id: account.id, title: null })
  const [name, setName] = useState(account.nickname)
  const setFilter = useFinUI((s) => s.setFilter)
  const setTab = useFinUI((s) => s.setTab)
  const close = useFinUI((s) => s.close)
  const held = heldCents(account)
  const count = data.txns.filter((t) => t.account_id === account.id).length
  const now = new Date()

  return (
    <div>
      <div style={{ textAlign: 'center', padding: '4px 0 14px' }}>
        <Caps size={14} spacing={0.2}>{account.nickname}</Caps>
        <div className={`fin-deco ${held != null && held < 0 ? 'fin-out' : ''}`} style={{ fontSize: 36, lineHeight: 1.15 }}>
          {held == null ? '—' : money(held)}
        </div>
        <div className="fin-dim" style={{ fontSize: 12.5, fontWeight: 600 }}>
          {account.balance_at ? `As of ${fullWhen(account.balance_at)} · ${ago(account.balance_at, now)}` : 'No balance seen yet'}
        </div>
      </div>
      <Fact label="Bank">{BANK[account.institution]}</Fact>
      <Fact label="Kind">{KIND[account.kind]}</Fact>
      <Fact label="Number">ending {account.last4}</Fact>
      {account.kind === 'credit_card' && account.balance_cents != null && <Fact label="Owed on the card">{money(account.balance_cents)}</Fact>}

      <button
        type="button"
        className="fin-button fin-solid press"
        style={{ width: '100%', marginTop: 16 }}
        disabled={count === 0}
        onClick={() => {
          fire('tap')
          setFilter({ accountId: account.id, category: null, query: '' })
          setTab('ledger')
          close()
        }}
      >
        {count === 0 ? 'No transactions yet' : `See its ${count.toLocaleString('en-US')} ${count === 1 ? 'transaction' : 'transactions'}`}
      </button>

      <form
        style={{ marginTop: 20 }}
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && name.trim() !== account.nickname) void renameAccount(account.id, name)
        }}
      >
        <Caps>Nickname</Caps>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input className="fin-input" aria-label="Nickname" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="done" />
          <button type="submit" className="fin-button" disabled={!name.trim() || name.trim() === account.nickname}>
            Save
          </button>
        </div>
      </form>

      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 18, minHeight: 44 }}>
        <span>
          <span className="block" style={{ fontSize: 14, fontWeight: 700 }}>Hide from the vault</span>
          <span className="fin-dim block" style={{ fontSize: 12, fontWeight: 500 }}>For a closed account: left out of the totals, never deleted.</span>
        </span>
        <input
          type="checkbox"
          checked={account.hidden}
          onChange={(e) => void setHidden(account.id, e.target.checked)}
          style={{ width: 22, height: 22, accentColor: 'var(--fin-gold)', flex: 'none' }}
        />
      </label>
    </div>
  )
}

function LinesBody({ data }: { data: FinanceData }) {
  const close = useFinUI((s) => s.close)
  const [over, setOver] = useState(String(data.settings.alert_over_cents / 100))
  const [low, setLow] = useState(String(data.settings.low_balance_cents / 100))
  const overCents = parseDollars(over)
  const lowCents = parseDollars(low)
  const valid = overCents !== null && overCents >= 100 && overCents <= 10_000_000 && lowCents !== null && lowCents <= 10_000_000

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        void saveLines(overCents!, lowCents!).then((ok) => ok && close())
      }}
    >
      <label className="block">
        <Caps>A charge over</Caps>
        <input className="fin-input" style={{ marginTop: 8 }} inputMode="decimal" aria-label="Alert for charges over, in dollars" value={over} onChange={(e) => setOver(e.target.value)} />
      </label>
      <label className="block" style={{ marginTop: 16 }}>
        <Caps>Checking or savings under</Caps>
        <input className="fin-input" style={{ marginTop: 8 }} inputMode="decimal" aria-label="Alert for balances under, in dollars" value={low} onChange={(e) => setLow(e.target.value)} />
      </label>
      <p className="fin-dim" style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.45 }}>
        The same lines for both of you. New transactions and balances are checked against them; alerts already raised stay as they are. Moves between your own accounts (Transfers) never count as a charge.
      </p>
      <button type="submit" className="fin-button fin-solid press" style={{ width: '100%', marginTop: 16 }} disabled={!valid}>
        Save the lines
      </button>
    </form>
  )
}
