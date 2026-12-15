import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useData } from '@/store/useData'
import type { DataAdapter } from '@/data/adapter'
import { buildSampleDb, SAMPLE_ME } from '@/preview/sampleData'
import { isCategory } from './model'
import * as actions from './actions'

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {} }) }))

/*
  The rules Finance lives by, checked from the client's side:

  - it shows money and never moves any (no control that pays, sends or
    transfers, and no write but the four a member may make);
  - the preview's made-up rows obey the database's own checks (032_finance.sql),
    so the preview never shows something the real thing would refuse.
*/

const finDir = resolve(__dirname)
const screens = readdirSync(finDir)
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => ({ file: f, src: readFileSync(resolve(finDir, f), 'utf8') }))

describe('Finance never moves money', () => {
  it('has no pay, send, transfer or Zelle control anywhere', () => {
    for (const { file, src } of screens) {
      expect(src, file).not.toMatch(/zelle|venmo|paypal|cash ?app/i)
      // Button text or labels that would move money.
      expect(src, file).not.toMatch(/>\s*(Pay|Send|Transfer|Move money|Withdraw|Deposit)\b/)
      expect(src, file).not.toMatch(/aria-label="(Pay|Send|Transfer|Withdraw)/)
    }
  })

  it('has exactly the writes a member may make', () => {
    expect(Object.keys(actions).sort()).toEqual(['markSeen', 'markUnseen', 'renameAccount', 'saveLines', 'setCategory', 'setHidden'])
  })

  describe('each write touches only its own columns', () => {
    const calls: { op: string; table: string; payload?: Record<string, unknown> }[] = []
    const fake: DataAdapter = {
      kind: 'supabase',
      list: async () => [] as never,
      insert: async (table, row) => {
        calls.push({ op: 'insert', table, payload: row as never })
        return row
      },
      update: async (table, _id, patch) => {
        calls.push({ op: 'update', table, payload: patch as never })
        return null
      },
      remove: async (table) => {
        calls.push({ op: 'remove', table })
      },
      claim: async () => ({ won: false }),
      unclaim: async () => null,
      steal: async () => ({ won: false }),
      completeRecurring: async () => ({ won: false }),
      subscribe: () => () => {},
    }

    beforeEach(() => {
      calls.length = 0
      const sample = buildSampleDb(new Date(2026, 11, 16, 15, 30))
      useData.setState({
        adapter: fake,
        fin_accounts: sample.fin_accounts!,
        fin_transactions: sample.fin_transactions!,
        fin_alerts: sample.fin_alerts!,
        fin_alert_seen: sample.fin_alert_seen!,
        fin_settings: sample.fin_settings!,
      })
    })

    it('a category: category and who set it, nothing else', async () => {
      const t = useData.getState().fin_transactions[0]
      expect(await actions.setCategory(t.id, 'Dining', SAMPLE_ME)).toBe(true)
      expect(calls).toEqual([{ op: 'update', table: 'fin_transactions', payload: { category: 'Dining', category_by: SAMPLE_ME } }])
      expect(useData.getState().fin_transactions[0].category).toBe('Dining')
    })

    it("clearing a category is the owner's choice too", async () => {
      const t = useData.getState().fin_transactions[0]
      await actions.setCategory(t.id, null, SAMPLE_ME)
      expect(calls).toEqual([{ op: 'update', table: 'fin_transactions', payload: { category: null, category_by: SAMPLE_ME } }])
    })

    it('edits a transaction from an older page in that page', async () => {
      const { useFinOlder } = await import('./older')
      const old = { ...useData.getState().fin_transactions[0], id: 'older-1', category: null }
      useFinOlder.setState({ rows: [old] })
      expect(await actions.setCategory('older-1', 'Travel', SAMPLE_ME)).toBe(true)
      expect(useFinOlder.getState().rows[0].category).toBe('Travel')
      expect(calls).toEqual([{ op: 'update', table: 'fin_transactions', payload: { category: 'Travel', category_by: SAMPLE_ME } }])
      useFinOlder.setState({ rows: [] })
    })

    it('refuses a category the database would, before sending it', async () => {
      const t = useData.getState().fin_transactions[0]
      expect(await actions.setCategory(t.id, 'Card 4111 1111', SAMPLE_ME)).toBe(false)
      expect(calls).toEqual([])
    })

    it('an account: its nickname or hidden switch, nothing else', async () => {
      const a = useData.getState().fin_accounts[0]
      await actions.renameAccount(a.id, 'Groceries account')
      await actions.setHidden(a.id, true)
      expect(calls).toEqual([
        { op: 'update', table: 'fin_accounts', payload: { nickname: 'Groceries account' } },
        { op: 'update', table: 'fin_accounts', payload: { hidden: true } },
      ])
      // No long numbers in a nickname.
      expect(await actions.renameAccount(a.id, 'Acct 123456789')).toBe(false)
      expect(calls).toHaveLength(2)
    })

    it('the lines: the two thresholds, nothing else', async () => {
      await actions.saveLines(75000, 20000)
      expect(calls).toEqual([{ op: 'update', table: 'fin_settings', payload: { alert_over_cents: 75000, low_balance_cents: 20000 } }])
    })

    it("seen marks: the member's own, added once and taken back", async () => {
      const [a1, a2] = useData.getState().fin_alerts
      // a2 is already seen by the sample member.
      await actions.markSeen([a1.id, a2.id], SAMPLE_ME)
      expect(calls).toHaveLength(1)
      expect(calls[0]).toMatchObject({ op: 'insert', table: 'fin_alert_seen', payload: { alert_id: a1.id, profile_id: SAMPLE_ME } })
      await actions.markUnseen(a1.id, SAMPLE_ME)
      expect(calls[1]).toEqual({ op: 'remove', table: 'fin_alert_seen' })
    })

    it('never inserts or deletes a money row', async () => {
      const t = useData.getState().fin_transactions[0]
      const a = useData.getState().fin_accounts[0]
      await actions.setCategory(t.id, 'Other', SAMPLE_ME)
      await actions.renameAccount(a.id, 'Main')
      await actions.setHidden(a.id, false)
      await actions.saveLines(50000, 10000)
      await actions.markSeen([useData.getState().fin_alerts[0].id], SAMPLE_ME)
      for (const c of calls.filter((c) => c.op !== 'update')) expect(c.table).toBe('fin_alert_seen')
    })
  })
})

describe("the preview's made-up money obeys the database's checks", () => {
  const db = buildSampleDb(new Date(2026, 11, 16, 15, 30))
  /** 032's fin_no_long_numbers: no run of nine digits once punctuation and spaces are out. */
  const noLongNumbers = (t: string | null) => !/[0-9]{9,}/.test((t ?? '').replace(/[^\p{L}\p{N}]/gu, ''))
  const shortLine = (t: string | null, max: number) => t === null || (t.length <= max && !/[\r\n\t]/.test(t) && noLongNumbers(t))

  it('keeps the last 4 digits and nothing more', () => {
    for (const a of db.fin_accounts!) {
      expect(a.last4).toMatch(/^[0-9]{4}$/)
      expect(shortLine(a.nickname, 30)).toBe(true)
      expect(['chase', 'td']).toContain(a.institution)
    }
  })

  it('refers to emails only by a hash, once per account', () => {
    const seen = new Set<string>()
    for (const t of db.fin_transactions!) {
      expect(t.source_ref).toMatch(/^[0-9a-f]{64}$/)
      const key = `${t.account_id}:${t.source_ref}`
      expect(seen.has(key), key).toBe(false)
      seen.add(key)
      expect(t.amount_cents).not.toBe(0)
      expect(shortLine(t.merchant, 60)).toBe(true)
      expect(shortLine(t.description, 120)).toBe(true)
      if (t.category) expect(isCategory(t.category), t.category).toBe(true)
    }
  })

  it('raises alerts the way the database would', () => {
    const line = db.fin_settings![0].alert_over_cents
    for (const a of db.fin_alerts!) {
      expect(shortLine(a.note, 140)).toBe(true)
      if (a.kind === 'large') {
        const t = db.fin_transactions!.find((x) => x.id === a.transaction_id)!
        expect(-t.amount_cents).toBeGreaterThan(line)
        expect(a.account_id).toBe(t.account_id)
      }
    }
    // Every charge over the line has its alert.
    const large = new Set(db.fin_alerts!.filter((a) => a.kind === 'large').map((a) => a.transaction_id))
    for (const t of db.fin_transactions!) {
      if (t.amount_cents < -line && t.category !== 'Transfers') expect(large.has(t.id), t.merchant).toBe(true)
    }
  })
})
