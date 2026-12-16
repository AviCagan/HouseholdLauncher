/**
 * The database's text rules for Finance (fin_digits, fin_no_long_numbers and
 * fin_short_line in 032_finance.sql), on the phone, so an edit the database
 * would refuse is stopped here with a clear message instead of a failed save.
 *
 * Digits are counted the database's way: after NFKC, every Unicode decimal
 * digit (\p{Nd}, any script) and the 69 characters that have a digit value
 * without being decimal digits and that NFKC leaves alone. digits.test.ts
 * checks both against 032's lists: every decimal digit this engine knows
 * must be one the database folds.
 */

/** Digit-valued, not decimal, not folded by NFKC (Unicode 15.1): [first code point, how many]. */
export const OTHER_DIGIT_RUNS: readonly (readonly [number, number])[] = [
  [0x1369, 9], // Ethiopic
  [0x19da, 1], // New Tai Lue
  [0x24f5, 9], // double circled
  [0x24ff, 1], // negative circled zero
  [0x2776, 9], // dingbat negative circled
  [0x2780, 9], // dingbat circled sans-serif
  [0x278a, 9], // dingbat negative circled sans-serif
  [0x10a40, 4], // Kharoshthi
  [0x10e60, 9], // Rumi
  [0x11052, 9], // Brahmi
]

const OTHER = new Set(OTHER_DIGIT_RUNS.flatMap(([start, n]) => Array.from({ length: n }, (_, i) => start + i)))
const DECIMAL = /\p{Nd}/u

/** How many digits the database counts in `text`. */
export function countDigits(text: string): number {
  let n = 0
  for (const ch of text.normalize('NFKC')) if (DECIMAL.test(ch) || OTHER.has(ch.codePointAt(0)!)) n++
  return n
}

/** The most digits a Finance text may hold: eight is already an account number. */
export const MAX_DIGITS = 7

/** Line breaks, tabs and every other control character, and the Unicode line and paragraph separators. */
const CONTROL = /[\p{Cc}\u0085\u2028\u2029]/u

/** Why a short Finance text (a nickname, up to `max` characters) would be refused, or null. */
export function shortLineProblem(text: string, max: number): string | null {
  if ([...text].length > max) return `Up to ${max} characters`
  if (CONTROL.test(text)) return 'Just one line'
  if (countDigits(text) > MAX_DIGITS) return `At most ${MAX_DIGITS} digits: anything longer looks like an account number`
  return null
}
