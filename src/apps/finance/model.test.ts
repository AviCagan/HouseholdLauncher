import { describe, expect, it } from 'vitest'
import type { FinAccount, FinAlert, FinAlertSeen, FinTransaction } from '@/data/types'
import {
  ago,
  alertText,
  barPercent,
  categoriesInUse,
  categoryChoices,
  dayLabel,
  filterLedger,
  financeTile,
  groupByDay,
  heldCents,
  isCategory,
  lastChecked,
  money,
  monthView,
  NO_FILTER,
  parseDollars,
  seenBy,
  sortAccounts,
  sums,
  vaultTotals,
} from './model'

/* Made-up accounts and amounts, on a fixed Wednesday afternoon. */
const NOW = new Date(2026, 11, 16, 15, 30) // Wed Dec 16, 2026, 3:30 pm
const iso = (d: number, h = 12, m = 0) => new Date(2026, 11, d, h, m).toISOString()
const isoNov = (d: number, h = 12) => new Date(2026, 10, d, h, 0).toISOString()
const ME = 'p-me'
const OTHER = 'p-other'

function acct(id: string, kind: FinAccount['kind'], balance: number | null, extra: Partial<FinAccount> = {}): FinAccount {
  return {
    id,
    institution: kind === 'savings' ? 'td' : 'chase',
    kind,
    nickname: id,
    last4: '0000',
    balance_cents: balance,
    balance_at: balance == null ? null : iso(16, 15, 24),
    hidden: false,
    created_by: null,
    updated_by: null,
    created_at: iso(1),
    updated_at: iso(1),
    ...extra,
  }
}

let n = 0
function txn(account: string, posted: string, cents: number, merchant: string, category: string | null = null, extra: Partial<FinTransaction> = {}): FinTransaction {
  n++
  return {
    id: `t${n}`,
    account_id: account,
    posted_at: posted,
    amount_cents: cents,
    merchant,
    description: null,
    category,
    category_by: null,
    source: 'email',
    source_ref: n.toString(16).padStart(64, '0'),
    created_by: null,
    updated_by: null,
    created_at: posted,
    updated_at: posted,
    ...extra,
  }
}

function alert(id: string, kind: FinAlert['kind'], account: string, extra: Partial<FinAlert> = {}): FinAlert {
  return {
    id,
    kind,
    account_id: account,
    transaction_id: null,
    amount_cents: null,
    threshold_cents: null,
    note: null,
    as_of: iso(15),
    created_by: null,
    updated_by: null,
    created_at: iso(15),
    updated_at: iso(15),
    ...extra,
  }
}

const checking = acct('Everyday', 'checking', 312088)
const savings = acct('Rainy day', 'savings', 529148)
const card = acct('Chase card', 'credit_card', 148610)

describe('money', () => {
  it('writes amounts the way the vault prints them', () => {
    expect(money(124000)).toBe('$1,240.00')
    expect(money(-148610)).toBe('−$1,486.10')
    expect(money(210000, { sign: true })).toBe('+$2,100.00')
    expect(money(-4210, { sign: true })).toBe('−$42.10')
    expect(money(841236, { whole: true })).toBe('$8,412')
    expect(money(0)).toBe('$0.00')
  })

  it('reads typed dollars, and nothing that is not one', () => {
    expect(parseDollars('500')).toBe(50000)
    expect(parseDollars('$1,250.50')).toBe(125050)
    expect(parseDollars('12.5')).toBe(1250)
    expect(parseDollars('abc')).toBeNull()
    expect(parseDollars('1.234')).toBeNull()
    expect(parseDollars('-5')).toBeNull()
  })
})

describe('the vault', () => {
  it('turns a card balance (what is owed) into the household side', () => {
    expect(heldCents(card)).toBe(-148610)
    expect(heldCents(checking)).toBe(312088)
    expect(heldCents(acct('new', 'checking', null))).toBeNull()
  })

  it('adds checking and savings into cash on hand, and takes the cards off for "after cards"', () => {
    const t = vaultTotals([checking, savings, card])
    expect(t.cash).toBe(312088 + 529148)
    expect(t.owed).toBe(148610)
    expect(t.net).toBe(312088 + 529148 - 148610)
    expect(t.hasCards).toBe(true)
  })

  it('leaves hidden accounts and accounts with no balance out of the totals', () => {
    const closed = acct('Old', 'checking', 99999, { hidden: true })
    const fresh = acct('Fresh', 'savings', null)
    expect(vaultTotals([checking, closed, fresh]).cash).toBe(312088)
    expect(vaultTotals([fresh]).cash).toBeNull()
    expect(vaultTotals([]).net).toBeNull()
  })

  it('sorts checking, savings, then cards', () => {
    expect(sortAccounts([card, savings, checking]).map((a) => a.kind)).toEqual(['checking', 'savings', 'credit_card'])
  })

  it('knows when a balance was last seen', () => {
    const older = acct('Older', 'checking', 1, { balance_at: iso(10) })
    expect(lastChecked([older, checking])).toBe(checking.balance_at)
    expect(lastChecked([acct('x', 'checking', null)])).toBeNull()
  })
})

describe('time words', () => {
  it('says how long ago', () => {
    expect(ago(iso(16, 15, 24), NOW)).toBe('6 min ago')
    expect(ago(iso(16, 15, 30), NOW)).toBe('just now')
    expect(ago(iso(16, 12, 0), NOW)).toBe('3 h ago')
    expect(ago(iso(15, 20), NOW)).toBe('yesterday')
    expect(ago(iso(12), NOW)).toBe('4 days ago')
    expect(ago(isoNov(3), NOW)).toBe('Nov 3')
  })

  it('heads the ledger days', () => {
    expect(dayLabel(iso(16, 9), NOW)).toBe('Today')
    expect(dayLabel(iso(15, 23), NOW)).toBe('Yesterday')
    expect(dayLabel(iso(14), NOW)).toBe('Monday')
    expect(dayLabel(iso(8), NOW)).toBe('Dec 8')
  })
})

describe('the ledger', () => {
  const rows = [
    txn('Everyday', iso(16, 9), -4210, 'Corner Grocer', 'Groceries'),
    txn('Chase card', iso(15, 19), -124000, 'ElectroWorld', 'Shopping', { description: 'Laptop' }),
    txn('Chase card', iso(15, 13), -1650, 'Noodle Bar', 'Dining'),
    txn('Everyday', iso(12, 9), 210000, 'Paycheck', 'Income'),
    txn('Everyday', iso(12, 9), -50000, 'Transfer to Rainy day', 'Transfers'),
    txn('Chase card', iso(10, 9), -1599, 'Streamly', null),
  ]
  const accounts = [checking, card]

  it('is newest first, whatever order the rows came in', () => {
    const out = filterLedger([...rows].reverse(), accounts, NO_FILTER)
    expect(out.map((t) => t.merchant)[0]).toBe('Corner Grocer')
    expect(out.map((t) => t.merchant).at(-1)).toBe('Streamly')
  })

  it('searches merchants, notes, categories, accounts and amounts', () => {
    const q = (query: string) => filterLedger(rows, accounts, { ...NO_FILTER, query }).map((t) => t.merchant)
    expect(q('grocer')).toEqual(['Corner Grocer'])
    expect(q('laptop')).toEqual(['ElectroWorld'])
    expect(q('dining')).toEqual(['Noodle Bar'])
    expect(q('1240')).toEqual(['ElectroWorld'])
    expect(q('42.10')).toEqual(['Corner Grocer'])
    expect(q('chase card noodle')).toEqual(['Noodle Bar'])
    expect(q('uncategorized')).toEqual(['Streamly'])
    expect(q('nothing like this')).toEqual([])
  })

  it('filters by account and by category', () => {
    expect(filterLedger(rows, accounts, { ...NO_FILTER, accountId: 'Chase card' })).toHaveLength(3)
    expect(filterLedger(rows, accounts, { ...NO_FILTER, category: 'Uncategorized' }).map((t) => t.merchant)).toEqual(['Streamly'])
    expect(filterLedger(rows, accounts, { query: 'e', accountId: 'Everyday', category: 'Income' }).map((t) => t.merchant)).toEqual(['Paycheck'])
  })

  it('groups into days with what went out each day (transfers are not spending)', () => {
    const days = groupByDay(filterLedger(rows, accounts, NO_FILTER), NOW)
    expect(days.map((d) => d.label)).toEqual(['Today', 'Yesterday', 'Saturday', 'Thursday'])
    expect(days[1].out).toBe(124000 + 1650)
    expect(days[2].out).toBe(0)
  })

  it('adds up money in and out', () => {
    expect(sums(rows)).toEqual({ out: 4210 + 124000 + 1650 + 50000 + 1599, in: 210000 })
  })

  it('offers the standard categories and any others in use', () => {
    const choices = categoryChoices([...rows, txn('Everyday', iso(1), -100, 'Pet place', 'Pets')])
    expect(choices).toContain('Groceries')
    expect(choices.at(-1)).toBe('Pets')
    expect(categoriesInUse(rows).at(-1)).toBe('Uncategorized')
  })

  it('accepts only categories the database will', () => {
    expect(isCategory('Bills & utilities')).toBe(true)
    expect(isCategory("Kids' stuff")).toBe(true)
    expect(isCategory('Card 4111')).toBe(false)
    expect(isCategory('')).toBe(false)
    expect(isCategory('x'.repeat(31))).toBe(false)
  })
})

describe('this month', () => {
  const rows = [
    txn('Everyday', iso(2), -4000, 'Corner Grocer', 'Groceries'),
    txn('Chase card', iso(14), -6000, 'Mega Mart', 'Groceries'),
    txn('Chase card', iso(15), 1500, 'Mega Mart', 'Groceries'), // a refund
    txn('Chase card', iso(10), -2500, 'Noodle Bar', 'Dining'),
    txn('Everyday', iso(12), 210000, 'Paycheck', 'Income'),
    txn('Everyday', iso(12), -50000, 'Transfer to Rainy day', 'Transfers'),
    txn('Chase card', isoNov(5), -9000, 'Mega Mart', 'Groceries'),
    txn('Chase card', isoNov(20), -3000, 'Lantern Cinema', 'Entertainment'),
    txn('Chase card', isoNov(28), -45900, 'Comfy Couch Co', null),
    txn('Chase card', new Date(2026, 9, 30).toISOString(), -99999, 'Long ago', 'Groceries'),
    txn('Chase card', iso(17), -7777, 'Tomorrow', 'Groceries'), // after now: not counted yet
  ]
  const view = monthView(rows, NOW)

  it('compares this month so far with the whole of last month, by category', () => {
    expect(view.month).toBe('December')
    expect(view.lastMonth).toBe('November')
    const groceries = view.rows.find((r) => r.category === 'Groceries')!
    expect(groceries.now).toBe(4000 + 6000 - 1500)
    expect(groceries.last).toBe(9000)
    expect(view.rows.find((r) => r.category === 'Uncategorized')!.last).toBe(45900)
  })

  it('leaves out transfers and income', () => {
    expect(view.rows.map((r) => r.category)).not.toContain('Transfers')
    expect(view.rows.map((r) => r.category)).not.toContain('Income')
    expect(view.totalNow).toBe(8500 + 2500)
    expect(view.totalLast).toBe(9000 + 3000 + 45900)
  })

  it('knows last month up to this day', () => {
    expect(view.lastByNow).toBe(9000)
  })

  it('sorts by this month, then last', () => {
    expect(view.rows[0].category).toBe('Groceries')
    expect(view.rows.at(-1)!.now).toBe(0)
  })

  it('draws bars that never vanish when there is something, and never overflow', () => {
    expect(barPercent(0, 100)).toBe(0)
    expect(barPercent(1, 10_000)).toBe(2)
    expect(barPercent(50, 100)).toBe(50)
    expect(barPercent(500, 100)).toBe(100)
  })
})

describe('alerts', () => {
  const big = txn('Chase card', iso(15, 19), -124000, 'ElectroWorld', 'Shopping')
  const odd = txn('Chase card', iso(14, 23), -8900, 'Night Owl Games')
  const bills = acct('Bills', 'checking', 8230, { last4: '3333' })
  const alerts = [
    alert('a1', 'large', 'Chase card', { transaction_id: big.id, amount_cents: -124000, threshold_cents: 50000, as_of: big.posted_at }),
    alert('a2', 'unusual', 'Chase card', { transaction_id: odd.id, note: 'First charge here', as_of: odd.posted_at }),
    alert('a3', 'low_balance', 'Bills', { amount_cents: 8230, threshold_cents: 10000, as_of: iso(16, 14) }),
    alert('a4', 'overdrawn', 'Bills', { amount_cents: -1240, as_of: iso(9) }),
  ]
  const accounts = [card, bills]
  const txns = [big, odd]

  it('says what each kind is about', () => {
    expect(alertText(alerts[0], accounts, txns, NOW)).toEqual({
      tag: 'Big charge',
      title: '$1,240.00 at ElectroWorld',
      sub: 'Chase card · yesterday · over your $500 line',
    })
    expect(alertText(alerts[1], accounts, txns, NOW).sub).toBe('Chase card · Monday · First charge here')
    expect(alertText(alerts[2], accounts, txns, NOW).title).toBe('Bills is down to $82.30')
    expect(alertText(alerts[2], accounts, txns, NOW).sub).toBe('••3333 · today · under your $100 line')
    expect(alertText(alerts[3], accounts, txns, NOW).title).toBe('Bills is overdrawn: −$12.40')
  })

  it('keeps seen marks per member', () => {
    const seen: FinAlertSeen[] = [
      { id: 's1', alert_id: 'a1', profile_id: ME, seen_at: iso(16) },
      { id: 's2', alert_id: 'a2', profile_id: OTHER, seen_at: iso(16) },
    ]
    expect([...seenBy(seen, ME)]).toEqual(['a1'])
    expect([...seenBy(seen, OTHER)]).toEqual(['a2'])
    expect(seenBy(seen, null).size).toBe(0)
  })

  describe('the home tile', () => {
    it('shows cash on hand and the newest alert this member has not seen', () => {
      const seen: FinAlertSeen[] = [{ id: 's1', alert_id: 'a3', profile_id: ME, seen_at: iso(16) }]
      const tile = financeTile([checking, savings, card, bills], alerts, txns, seen, ME)
      expect(tile.total).toBe(money(312088 + 529148 + 8230, { whole: true }))
      expect(tile.alert).toBe('$1,240 at ElectroWorld')
      expect(tile.unseen).toBe(3)
    })

    it('moves on to the next alert once the newest is seen, by this member only', () => {
      const seen: FinAlertSeen[] = [
        { id: 's1', alert_id: 'a3', profile_id: ME, seen_at: iso(16) },
        { id: 's2', alert_id: 'a1', profile_id: ME, seen_at: iso(16) },
        { id: 's3', alert_id: 'a2', profile_id: OTHER, seen_at: iso(16) },
      ]
      expect(financeTile(accounts, alerts, txns, seen, ME).alert).toBe('$89.00 at Night Owl Games')
      expect(financeTile(accounts, alerts, txns, [], ME).alert).toBe('Bills is low')
    })

    it('says nothing it does not know', () => {
      expect(financeTile([], [], [], [], ME)).toEqual({ total: null, alert: null, unseen: 0 })
    })
  })
})
