import { useMemo, useRef, useState } from 'react'
import { useData } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import { useLauncher } from '@/store/useLauncher'
import { useNow } from '@/lib/ticker'
import { fire } from '@/lib/haptics'
import { parsePrice } from '@/lib/money'
import { ZipperSwipe } from '@/components/primitives/ZipperSwipe'
import { addDebt, markPaid, markUnpaid, removeDebt } from './actions'
import { ago, ledgerMoney, ledgerSide, paidEarlier, splitWho, type LedgerLine, type LedgerSide } from './ledger'
import { knownNames, normaliseName, settleCandidates } from './summary'
import type { Debt, DebtDirection } from '@/data/types'
import './owe.css'

/**
 * Owe & Owed on a phone, as a ledger (approved Dec 14 design): green-ruled
 * paper with a red margin, the two totals, a line per person on each side,
 * and today's settlements stamped PAID where they stood.
 *
 * Settling stays deliberate. "Got paid" / "Paid" opens the payment sheet for
 * that person's whole balance (it clears the smallest entries first), and a
 * single entry is still settled by pulling its zipper — open a person's line
 * to see their entries. Nothing here marks money paid on one tap.
 */
export function Ledger({
  onPay,
  onSettle,
  onEdit,
}: {
  onPay: (key: string, direction: DebtDirection) => void
  onSettle: (key: string) => void
  onEdit: (debt: Debt) => void
}) {
  const debts = useData((s) => s.debts)
  const profiles = useData((s) => s.profiles)
  const profileId = useProfile((s) => s.profileId)
  const goHome = useLauncher((s) => s.goHome)
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])
  const [historyOpen, setHistoryOpen] = useState(false)

  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.display_name ?? null
  const inbound = useMemo(() => ledgerSide(debts, 'owed_to_us', profileId, nameOf, now), [debts, profileId, profiles, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const outbound = useMemo(() => ledgerSide(debts, 'we_owe', profileId, nameOf, now), [debts, profileId, profiles, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const earlier = useMemo(() => paidEarlier(debts, now), [debts, now])
  const both = useMemo(() => settleCandidates(debts), [debts])
  const empty = inbound.lines.length + outbound.lines.length + inbound.paidToday.length + outbound.paidToday.length === 0

  return (
    <div className="owe-ledger relative h-full overflow-hidden">
      <div className="scroll-y h-full" style={{ paddingBottom: 'calc(var(--safe-bottom) + 110px)' }}>
        <header className="relative flex items-center" style={{ padding: 'max(var(--safe-top), 14px) 16px 0 56px', gap: 10 }}>
          <button
            type="button"
            aria-label="Back to home"
            onClick={() => {
              fire('tap')
              goHome()
            }}
            className="owe-back grid place-items-center"
            style={{ position: 'absolute', left: 8, top: 'max(var(--safe-top), 14px)' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <h1 className="owe-type" style={{ margin: 0, fontSize: 26, lineHeight: '40px' }}>
            Owe &amp; Owed
          </h1>
        </header>

        <div className="grid grid-cols-2" style={{ margin: '14px 16px 0 56px', gap: 10 }}>
          <Total label="OWED TO US" side={inbound} tone="in" />
          <Total label="WE OWE" side={outbound} tone="out" />
        </div>

        <div className="flex flex-col" style={{ padding: '18px 16px 0 56px', gap: 10 }}>
          {both.map((c) => {
            const net = c.owedToUs - c.weOwe
            return (
              <button key={c.key} type="button" onClick={() => onSettle(c.key)} className="owe-note text-left">
                <b>{c.name}</b> is on both sides —{' '}
                {net === 0 ? 'it cancels out exactly' : net > 0 ? `nets to ${ledgerMoney(net)} owed to us` : `nets to ${ledgerMoney(-net)} we owe`}.{' '}
                <span style={{ textDecoration: 'underline' }}>Settle</span>
              </button>
            )
          })}

          {empty && (
            <p className="owe-type" style={{ fontSize: 14, color: 'var(--o-dim)', margin: '8px 0' }}>
              Nothing on the books. Add who owes whom below.
            </p>
          )}

          <Side side={inbound} label="— owed to us —" onPay={onPay} onEdit={onEdit} profileId={profileId} />
          <Side side={outbound} label="— we owe —" onPay={onPay} onEdit={onEdit} profileId={profileId} first={inbound.lines.length + inbound.paidToday.length === 0} />

          {earlier.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  fire('tap')
                  setHistoryOpen((o) => !o)
                }}
                aria-expanded={historyOpen}
                className="owe-type self-start"
                style={{ fontSize: 13, color: 'var(--o-dim)', marginTop: 4, background: 'none', border: 0, padding: '4px 0' }}
              >
                — settled earlier ({earlier.length}) {historyOpen ? '⌄' : '›'} —
              </button>
              {historyOpen &&
                earlier.map((d) => (
                  <div key={d.id} className="owe-row owe-row--paid flex items-center" style={{ gap: 10 }}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline" style={{ gap: 8 }}>
                        <span className="truncate" style={{ fontSize: 15, fontWeight: 800 }}>{d.counterparty}</span>
                        <span className="owe-type" style={{ fontSize: 16 }}>{ledgerMoney(d.amount_cents)}</span>
                      </div>
                      <div className="truncate" style={{ fontSize: 12, fontWeight: 600 }}>
                        {d.direction === 'owed_to_us' ? 'They paid us' : 'We paid'}
                        {d.reason ? ` · ${d.reason}` : ''}
                        {d.paid_at ? ` · ${ago(d.paid_at, now)}` : ''}
                      </div>
                    </div>
                    <button type="button" className="owe-small" onClick={() => void markUnpaid(d, profileId)}>
                      Undo
                    </button>
                    <button type="button" className="owe-small" aria-label="Delete" onClick={() => void removeDebt(d)}>
                      ✕
                    </button>
                  </div>
                ))}
            </>
          )}
        </div>
      </div>

      <AddBar debts={debts} profileId={profileId} />
    </div>
  )
}

function Total({ label, side, tone }: { label: string; side: LedgerSide; tone: 'in' | 'out' }) {
  return (
    <div className="owe-card" style={{ padding: '10px 12px' }}>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', color: 'var(--o-dim)' }}>{label}</div>
      <div className="owe-type" style={{ fontSize: 26, color: tone === 'in' ? 'var(--o-green)' : 'var(--o-red)' }}>
        {ledgerMoney(side.total)}
      </div>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--o-dim)' }}>
        {side.people === 0 ? 'nobody' : side.people === 1 ? '1 person' : `${side.people} people`}
      </div>
    </div>
  )
}

function Side({
  side,
  label,
  first = false,
  profileId,
  onPay,
  onEdit,
}: {
  side: LedgerSide
  label: string
  first?: boolean
  profileId: string | null
  onPay: (key: string, direction: DebtDirection) => void
  onEdit: (debt: Debt) => void
}) {
  if (side.lines.length === 0 && side.paidToday.length === 0) return null
  return (
    <>
      <div className="owe-type" style={{ fontSize: 13, color: 'var(--o-dim)', marginTop: first || side.direction === 'owed_to_us' ? 0 : 4 }}>
        {label}
      </div>
      {side.lines.map((line) => (
        <Line key={line.person.key} line={line} direction={side.direction} profileId={profileId} onPay={onPay} onEdit={onEdit} />
      ))}
      {side.paidToday.map(({ debt, note }) => (
        <div key={debt.id} className="owe-row owe-row--paid relative flex items-center" data-side={side.direction}>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline" style={{ gap: 8 }}>
              <span style={{ fontSize: 16, fontWeight: 800, textDecoration: 'line-through' }}>{debt.counterparty}</span>
              <span className="owe-type" style={{ fontSize: 18, textDecoration: 'line-through' }}>{ledgerMoney(debt.amount_cents)}</span>
            </div>
            <div className="truncate" style={{ fontSize: 12, fontWeight: 600 }}>{note}</div>
          </div>
          <span aria-label="Paid" className="owe-stamp">PAID</span>
        </div>
      ))}
    </>
  )
}

function Line({
  line,
  direction,
  profileId,
  onPay,
  onEdit,
}: {
  line: LedgerLine
  direction: DebtDirection
  profileId: string | null
  onPay: (key: string, direction: DebtDirection) => void
  onEdit: (debt: Debt) => void
}) {
  const [open, setOpen] = useState(false)
  const inbound = direction === 'owed_to_us'
  return (
    <div className="owe-row" data-side={direction}>
      <div className="flex items-center" style={{ gap: 12 }}>
        <button
          type="button"
          className="min-w-0 flex-1 text-left"
          aria-expanded={open}
          onClick={() => {
            fire('tap')
            if (line.entries.length === 1) onEdit(line.entries[0])
            else setOpen((o) => !o)
          }}
        >
          <span className="flex items-baseline" style={{ gap: 8 }}>
            <span className="truncate" style={{ fontSize: 16, fontWeight: 800 }}>{line.person.name}</span>
            <span className="owe-type shrink-0" style={{ fontSize: 18, color: inbound ? 'var(--o-green)' : 'var(--o-red)' }}>
              {ledgerMoney(line.person.total)}
            </span>
          </span>
          <span className="block truncate" style={{ fontSize: 12, fontWeight: 600, color: 'var(--o-note)' }}>
            {line.note}
            {line.entries.length > 1 ? (open ? ' ⌄' : ' ›') : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            fire('tap')
            onPay(line.person.key, direction)
          }}
          aria-label={`${inbound ? 'Got paid' : 'Paid'}: ${line.person.name}`}
          className={inbound ? 'owe-pay owe-pay--in' : 'owe-pay owe-pay--out'}
        >
          {inbound ? 'Got paid' : 'Paid'}
        </button>
      </div>
      {open && line.entries.length > 1 && (
        <div className="flex flex-col" style={{ marginTop: 8, gap: 6, borderTop: '1px dashed var(--o-rule)', paddingTop: 8 }}>
          {line.entries.map((d) => (
            <div key={d.id} className="flex items-center" style={{ gap: 10 }}>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onEdit(d)}>
                <span className="owe-type" style={{ fontSize: 15 }}>{ledgerMoney(d.amount_cents)}</span>{' '}
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--o-note)' }}>{d.reason ?? 'no reason given'}</span>
              </button>
              <ZipperSwipe
                onCommit={() => void markPaid(d, profileId)}
                label="Paid"
                color={inbound ? 'var(--o-green)' : 'var(--o-red)'}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** The dark bar at the bottom: which way, who, how much, add. */
function AddBar({ debts, profileId }: { debts: Debt[]; profileId: string | null }) {
  const [direction, setDirection] = useState<DebtDirection>('owed_to_us')
  const [who, setWho] = useState('')
  const [amount, setAmount] = useState('')
  const whoRef = useRef<HTMLInputElement>(null)
  const cents = parsePrice(amount)
  const { name, reason } = splitWho(who)
  const ready = name.length > 0 && cents !== null && cents > 0

  const suggestions = useMemo(() => {
    const typed = normaliseName(name)
    if (!typed) return []
    return knownNames(debts)
      .filter((n) => normaliseName(n).includes(typed) && normaliseName(n) !== typed)
      .slice(0, 4)
  }, [name, debts])

  async function submit() {
    if (!ready || cents === null) return
    const typed = { who, amount }
    setWho('')
    setAmount('')
    whoRef.current?.focus()
    const id = await addDebt({ direction, counterparty: name, amountCents: cents, reason, profileId })
    if (!id) {
      setWho((w) => w || typed.who)
      setAmount((a) => a || typed.amount)
    }
  }

  return (
    <div className="absolute" style={{ left: 12, right: 12, bottom: 'calc(var(--safe-bottom) + 14px)' }}>
      {suggestions.length > 0 && (
        <div className="mb-2 flex flex-wrap" style={{ gap: 6 }}>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                fire('snap')
                setWho(reason ? `${s} for ${reason}` : s)
              }}
              className="owe-suggest"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="owe-bar flex items-center"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            fire('snap')
            setDirection((d) => (d === 'owed_to_us' ? 'we_owe' : 'owed_to_us'))
          }}
          aria-label={`Direction: ${direction === 'owed_to_us' ? 'they owe us' : 'we owe them'}. Switch`}
          className="owe-dir shrink-0"
        >
          {direction === 'owed_to_us' ? 'Owes us' : 'We owe'}
        </button>
        <input
          ref={whoRef}
          aria-label="Who"
          placeholder="Who?"
          value={who}
          onChange={(e) => setWho(e.target.value)}
          autoCapitalize="words"
          autoCorrect="off"
          enterKeyHint="next"
          className="owe-field min-w-0 flex-1"
        />
        <input
          aria-label="Amount"
          placeholder="$0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          enterKeyHint="done"
          className="owe-field owe-type"
          style={{ width: 96 }}
        />
        <button type="submit" aria-label="Add" disabled={!ready} className="owe-add grid shrink-0 place-items-center">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </form>
    </div>
  )
}
