import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OTHER_DIGIT_RUNS, countDigits, shortLineProblem } from './digits'

/* The phone's copy of the database's digit rule must be the database's. */
const sql = readFileSync(resolve(__dirname, '../../../supabase/032_finance.sql'), 'utf8')
const hex = (block: string) => [...block.matchAll(/x'([0-9A-F]+)'::int(?:,\s*(\d+),\s*(\d+))?/g)]

describe("Finance's digit rule matches 032", () => {
  const startsBlock = sql.slice(sql.indexOf('starts int[] := array['), sql.indexOf('];', sql.indexOf('starts int[] := array[')))
  const othersBlock = sql.slice(sql.indexOf('others int[] := array['), sql.indexOf('];', sql.indexOf('others int[] := array[')))

  it('lists the same non-decimal digit characters', () => {
    const fromSql = hex(othersBlock).map((m) => [parseInt(m[1], 16), Number(m[3])])
    expect(fromSql).toEqual(OTHER_DIGIT_RUNS.map(([a, n]) => [a, n]))
  })

  it("folds every decimal digit the phone counts (\\p{Nd} outside ASCII starts one of 032's sets)", () => {
    const starts = new Set(hex(startsBlock).map((m) => parseInt(m[1], 16)))
    let checked = 0
    for (let cp = 0x80; cp <= 0x10ffff; cp++) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue
      const ch = String.fromCodePoint(cp)
      if (!/\p{Nd}/u.test(ch)) continue
      const runStart = [...starts].find((s) => cp >= s && cp < s + 10)
      expect(runStart, `U+${cp.toString(16)}`).toBeDefined()
      checked++
    }
    expect(checked).toBe(starts.size * 10)
  })
})

describe('a nickname, checked as the database would', () => {
  it('counts digits in any script and style, as one number however split', () => {
    expect(countDigits('Store 0042, Dec 14')).toBe(6)
    expect(countDigits('❹❶❶❶ ❶❶❶❶')).toBe(8) // dingbat circled
    expect(countDigits('፬፩፩፩፩፩፩፩')).toBe(8) // Ethiopic
    expect(countDigits('⓸⓵⓵⓵⓵⓵⓵⓵')).toBe(8) // double circled
    expect(countDigits('４１１１')).toBe(4) // full width
    expect(countDigits('٤١١١')).toBe(4) // Arabic-Indic
    expect(countDigits('a1234 b5678')).toBe(8)
    expect(countDigits('••4417')).toBe(4)
  })

  it('says why a name would be refused, before it is sent', () => {
    expect(shortLineProblem('Everyday', 30)).toBeNull()
    expect(shortLineProblem('Bills 2026', 30)).toBeNull()
    expect(shortLineProblem('a1234 b5678', 30)).toMatch(/At most 7 digits/)
    expect(shortLineProblem('４１１１１１１１', 30)).toMatch(/At most 7 digits/)
    expect(shortLineProblem('x'.repeat(31), 30)).toBe('Up to 30 characters')
    expect(shortLineProblem('two\nlines', 30)).toBe('Just one line')
    expect(shortLineProblem('a\u2028b', 30)).toBe('Just one line')
  })
})
