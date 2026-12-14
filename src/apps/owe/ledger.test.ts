import { describe, expect, it } from 'vitest'
import { buildSampleDb, SAMPLE_ME, SAMPLE_PARTNER } from '@/preview/sampleData'
import type { Debt } from '@/data/types'
import { ago, ledgerMoney, ledgerSide, paidEarlier, splitWho } from './ledger'

const NOW = new Date(2026, 0, 4, 18, 30)
const debts = buildSampleDb(NOW).debts as Debt[]
const nameOf = (id: string) => (id === SAMPLE_PARTNER ? 'Pat' : id === SAMPLE_ME ? 'Me' : null)

describe('ledgerSide', () => {
  const inbound = ledgerSide(debts, 'owed_to_us', SAMPLE_ME, nameOf, NOW)
  const outbound = ledgerSide(debts, 'we_owe', SAMPLE_ME, nameOf, NOW)

  it('totals each side and counts the people on it', () => {
    expect(inbound.total).toBe(6050)
    expect(inbound.people).toBe(2)
    expect(outbound.total).toBe(8500)
    expect(outbound.people).toBe(1)
  })

  it('writes a line per person, largest first, with what it was for and when', () => {
    expect(inbound.lines.map((l) => `${l.person.name} ${l.person.total}`)).toEqual(['Sam 4200', 'Rivka 1850'])
    expect(inbound.lines[0].note).toBe('Concert tickets · 2 weeks ago')
  })

  it('says who lent it when it was the other person', () => {
    expect(inbound.lines[1].note).toBe('Pizza night · Pat lent')
  })

  it('rolls up a person listed twice into one line', () => {
    expect(outbound.lines).toHaveLength(1)
    expect(outbound.lines[0].entries).toHaveLength(2)
    expect(outbound.lines[0].note).toMatch(/^2 entries · newest/)
  })

  it('keeps what was settled today on its side, to be stamped PAID', () => {
    expect(outbound.paidToday.map((p) => p.debt.counterparty)).toEqual(['Eli'])
    expect(outbound.paidToday[0].note).toBe('Birthday gift split · paid today')
    expect(paidEarlier(debts, NOW)).toEqual([])
  })
})

describe('helpers', () => {
  it('ago', () => {
    expect(ago(new Date(2026, 0, 4, 9).toISOString(), NOW)).toBe('today')
    expect(ago(new Date(2026, 0, 3).toISOString(), NOW)).toBe('yesterday')
    expect(ago(new Date(2025, 11, 21).toISOString(), NOW)).toBe('2 weeks ago')
  })
  it('ledgerMoney always prints cents', () => {
    expect(ledgerMoney(6050)).toBe('$60.50')
    expect(ledgerMoney(8500)).toBe('$85.00')
    expect(ledgerMoney(123456)).toBe('$1,234.56')
  })
  it('splitWho takes a reason after "for"', () => {
    expect(splitWho('Sam for pizza night')).toEqual({ name: 'Sam', reason: 'pizza night' })
    expect(splitWho('  Rivka  ')).toEqual({ name: 'Rivka', reason: null })
  })
})
