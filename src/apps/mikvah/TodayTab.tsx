import { useMemo, useState } from 'react'
import { cycleAt, nextThing, place, statusAt, vesetName, type Cycle } from './engine'
import { cap, countdown, dateBoth, time, tzAt, when } from './format'
import { openSheet, useMkUI, why } from './store'
import { S } from './strings'
import { AskBadge, Btn, Card } from './ui'
import { useHer } from './useMikvah'
import { hasExpected, legend, nightName, onahWhen, slotState, stripNumber, todaysSlots, weekStrip, type StripHalf } from './todayView'

/**
 * Today (approved Dec 14 design, Calendar-Today): the week as a strip of
 * days, each split into its night (on top) and its day, coloured by status;
 * today's status with how far through the count she is; today's two
 * bedikot; mikvah night with its time and the preparation list; and what's
 * coming up. Everything else Today always showed — the next thing to do,
 * questions waiting for her rav, notes — follows, in the same cards.
 *
 * Every colour comes with its words, and every status keeps its "Why?".
 */

const TONE_VAR: Record<string, string> = {
  waiting: 'var(--mk-wait)',
  counting: 'var(--mk-count)',
  after_seven: 'var(--mk-count)',
  mikvah: 'var(--mk-mikvah)',
  tehorah: 'var(--mk-tehorah)',
  none: 'var(--surface-3)',
}

const LEGEND_LABEL: Record<string, string> = {
  waiting: 'Niddah · waiting',
  counting: 'Niddah · counting',
  after_seven: 'Niddah · seven done',
  mikvah: 'Mikvah night',
  tehorah: 'Tehorah',
  none: 'Nothing logged',
}

/*
  An expected half (after mikvah night, before an immersion is logged) is the
  tehorah colour, faded and hatched: a forecast, never mistaken for her status.
*/
const EXPECTED_FILL =
  'repeating-linear-gradient(135deg, color-mix(in oklab, var(--mk-tehorah) 48%, transparent) 0 3px, color-mix(in oklab, var(--mk-tehorah) 16%, transparent) 3px 7px)'
const EXPECTED_NOTE =
  'The faded days after mikvah night are what the calendar expects if you immerse that night. They are not your status yet: until the immersion is logged you are still niddah and the harchakot apply. Log it, and they turn solid.'

const halfLabel = (h: StripHalf) => (h.expected ? 'tehorah, expected after mikvah night' : (LEGEND_LABEL[h.kind] ?? h.kind))

export function TodayTab() {
  const c = useHer()
  const { result, zmanim: z, stored: s, now } = c
  const strip = useMemo(() => (result && z ? weekStrip(result, now, z, s) : []), [result, z, s, now])
  const expected = hasExpected(strip)

  if (!z || !result) {
    return (
      <Card tone="ask">
        <p className="text-[14.5px]">{S.today.noHome}</p>
        <Btn className="mt-3" onClick={() => openSheet({ kind: 'settings' })}>
          {S.more.settings}
        </Btn>
      </Card>
    )
  }

  const st = statusAt(result, now, z, s)
  const next = nextThing(result, now, z, s)
  const cyc = cycleAt(result, now)
  const here = place(now, z, s).onah
  const tz = tzAt(now, z)
  const open = result.flags.filter((f) => f.ruling === null).sort((a, b) => b.at - a.at)
  const niddah = st.kind === 'waiting' || st.kind === 'counting' || st.kind === 'after_seven' || (st.kind === 'mikvah' && cyc?.immersion === null)
  const recent = result.warnings.filter((w) => w.at > now - 10 * 86_400_000 && w.at <= now)
  const upcoming = result.vestot.filter((v) => v.end > now && (v.kind !== 'or_zarua' || s.orZarua)).slice(0, 3)
  const separation = result.separation.filter((x) => x.abs >= here.abs && x.abs <= here.abs + 30)
  const tone = TONE_VAR[st.kind] ?? 'var(--mk-none)'
  const slots = st.kind === 'counting' ? todaysSlots(cyc, st.day) : []
  const showMikvah = cyc?.mikvah && cyc.hefsek
  // The bedikot and mikvah cards say what's next during the count; otherwise the "Next" card does.
  const showNext = next && Number.isFinite(next.at) && slots.length === 0 && !showMikvah

  return (
    <div className="flex flex-col" style={{ gap: 10, paddingBottom: 'calc(var(--safe-bottom) + 92px)' }}>
      {/* The week */}
      {strip.length > 0 && (
        <div className="mk-card" style={{ padding: 12, borderRadius: 16 }}>
          <div
            role="img"
            aria-label={`This week: ${strip.map((d) => `${d.weekday} night ${halfLabel(d.night)}, day ${halfLabel(d.day)}`).join('; ')}`}
            className="grid text-center"
            style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}
          >
            {strip.map((d) => {
              const n = stripNumber(d)
              return (
                <div key={d.abs}>
                  <div style={{ fontSize: 11, fontWeight: d.today ? 800 : 700, color: d.today ? 'var(--text)' : 'var(--text-dim)' }}>{d.weekday}</div>
                  <div
                    className="relative overflow-hidden"
                    style={{ marginTop: 5, height: 44, borderRadius: 8, outline: d.today ? '2px solid var(--text)' : undefined, outlineOffset: 1 }}
                  >
                    <Half h={d.night} />
                    <Half h={d.day} divider />
                    {n !== null && (
                      <span className="absolute inset-0 grid place-items-center" style={{ font: '800 14px Inter, system-ui, sans-serif', color: 'var(--bg)' }}>
                        {n}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="flex flex-wrap" style={{ marginTop: 10, gap: '4px 12px', fontSize: 11.5, fontWeight: 600, color: 'var(--text-dim)' }}>
            {legend(strip).map((k) => (
              <span key={k} className="flex items-center" style={{ gap: 5 }}>
                <span aria-hidden style={{ width: 9, height: 9, borderRadius: 5, background: TONE_VAR[k] }} />
                {LEGEND_LABEL[k]}
              </span>
            ))}
            {expected && (
              <span className="flex items-center" style={{ gap: 5 }}>
                <span aria-hidden style={{ width: 9, height: 9, borderRadius: 5, background: EXPECTED_FILL, boxShadow: 'inset 0 0 0 1px color-mix(in oklab, var(--mk-tehorah) 60%, transparent)' }} />
                Tehorah · expected
              </span>
            )}
            {strip.some((d) => d.night.onah || d.day.onah) && (
              <span className="flex items-center" style={{ gap: 5 }}>
                <span aria-hidden style={{ width: 9, height: 3, borderRadius: 2, background: 'var(--mk-onah)' }} />
                Onat perishah
              </span>
            )}
            <span style={{ color: 'var(--text-faint)' }}>Top half is the night</span>
          </div>
          {expected && (
            <div className="flex items-center" style={{ marginTop: 6, gap: 8, borderTop: '1px solid var(--border)' }}>
              <span className="flex-1" style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-dim)', lineHeight: 1.35, paddingTop: 6 }}>
                Faded days are expected, not logged. They turn solid when you log the immersion.
              </span>
              <WhyLink ruleId="M1" note={EXPECTED_NOTE} />
            </div>
          )}
        </div>
      )}

      {/* Today */}
      <div className="mk-card" style={{ padding: '14px 14px 6px', borderRadius: 16, borderLeft: `4px solid ${tone}` }}>
        <div className="flex items-start" style={{ gap: 8 }}>
          <div className="min-w-0 flex-1">
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: tone }}>
              TODAY · {here.half.toUpperCase()} ONAH
            </div>
            <h2 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 800, lineHeight: 1.2 }}>
              {S.today.status[st.kind]}
              {st.day !== undefined && st.of !== undefined && <span style={{ color: tone }}> · day {st.day} of {st.of}</span>}
            </h2>
          </div>
          <WhyLink ruleId={st.ruleId} />
        </div>
        {st.day !== undefined && st.of !== undefined && (
          <div role="img" aria-label={`Day ${st.day} of ${st.of}`} className="flex" style={{ marginTop: 10, gap: 5 }}>
            {Array.from({ length: st.of }, (_, i) => (
              <span key={i} style={{ flex: 1, height: 8, borderRadius: 4, background: i < st.day! ? tone : 'var(--surface-3)' }} />
            ))}
          </div>
        )}
        {!/^(Niddah — (waiting|counting), day \d+ of \d+|Tehorah)$/.test(st.line) && (
          <p style={{ margin: '8px 0 0', fontSize: 13.5, color: 'var(--text-dim)' }}>{st.line}</p>
        )}
        {st.vestot.map((v) => (
          <div key={v.key} className="flex items-center" style={{ marginTop: 10, gap: 8, minHeight: 44, borderTop: '1px solid var(--border)', fontSize: 13 }}>
            <span className="flex-1">
              <b style={{ color: 'var(--mk-onah)' }}>Onat perishah now</b> · {vesetName(v.kind)} · until {time(v.end, tz)}
            </span>
            <WhyLink ruleId={v.ruleId} />
          </div>
        ))}
        {niddah && (
          <div className="flex items-center" style={{ marginTop: 10, gap: 8, minHeight: 44, borderTop: '1px solid var(--border)' }}>
            <span className="flex-1" style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-dim)' }}>
              The harchakot apply until immersion.
            </span>
            <WhyLink ruleId="HR" />
          </div>
        )}
        {!niddah && st.vestot.length === 0 && <div style={{ height: 8 }} />}
      </div>

      {/* Today's bedikot */}
      {slots.length > 0 && cyc && (
        <div className="mk-card" style={{ padding: 12, borderRadius: 16 }}>
          <div className="flex items-baseline justify-between">
            <span style={{ fontSize: 14, fontWeight: 800 }}>Bedikot · the seven days</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-dim)' }}>Today</span>
          </div>
          <div className="grid grid-cols-2" style={{ marginTop: 8, gap: 8 }}>
            {slots.map((slot) => {
              const state = slotState(slot, now)
              const label = slot.part === 'morning' ? 'Morning' : 'Afternoon'
              const words =
                state === 'clean' ? 'Clean' : state === 'other' ? S.result[slot.result!] : state === 'open' ? 'Log it' : state === 'missed' ? 'Missed' : `from ${time(slot.opens, tz)}`
              const solid = state === 'clean' || state === 'other'
              const color = state === 'clean' ? 'var(--mk-tehorah)' : state === 'other' ? 'var(--mk-ask)' : 'var(--text-faint)'
              return (
                <button
                  key={slot.part}
                  type="button"
                  aria-pressed={state === 'clean'}
                  onClick={() => openSheet({ kind: 'bedikot', cycleId: cyc.id })}
                  style={{
                    height: 48,
                    borderRadius: 12,
                    border: `1.5px ${solid ? 'solid' : 'dashed'} ${color}`,
                    background: solid ? `color-mix(in oklab, ${color} 12%, transparent)` : 'transparent',
                    color: 'var(--text)',
                    font: '700 13px Inter, system-ui, sans-serif',
                  }}
                >
                  {label} · {words}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {showMikvah && <MikvahCard cycle={cyc!} />}

      {showNext && next && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => goFor(next.ruleId, cyc)}
          className="mk-card flex items-center"
          style={{ padding: '12px 12px 12px 14px', borderRadius: 16, borderLeft: `4px solid ${tone}`, gap: 10, cursor: 'pointer' }}
        >
          <div className="min-w-0 flex-1">
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: 'var(--text-dim)' }}>{S.today.next.toUpperCase()}</div>
            <div style={{ marginTop: 2, fontSize: 17, fontWeight: 800, lineHeight: 1.25 }}>{next.label}</div>
            <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-dim)' }}>
              {when(next.at, z)} · {countdown(next.at - now)}
            </div>
          </div>
          <WhyLink ruleId={next.ruleId} />
        </div>
      )}

      {open.length > 0 && (
        <div className="flex flex-col" style={{ gap: 8 }}>
          <h2 style={{ margin: '4px 0 0', fontSize: 14, fontWeight: 800 }}>{S.today.flags}</h2>
          {open.map((f) => (
            <Card key={f.key} tone="ask" onClick={() => openSheet({ kind: 'flag', key: f.key })}>
              <AskBadge />
              <p className="mt-1 text-[15px] font-semibold leading-snug">{f.title}</p>
              <p className="mk-dim mt-1 text-[13px] leading-snug">{f.holds}</p>
            </Card>
          ))}
        </div>
      )}

      {(upcoming.length > 0 || separation.length > 0) && (
        <div style={{ marginTop: 4 }}>
          <div className="flex items-center justify-between" style={{ height: 24 }}>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>{S.today.upcoming}</h2>
            <button type="button" onClick={() => useMkUI.getState().setTab('onot')} style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-text)' }}>
              All
            </button>
          </div>
          <div className="mk-card" style={{ marginTop: 6, borderRadius: 16 }}>
            {upcoming.map((v, i) => (
              <button
                key={v.key}
                type="button"
                onClick={() => why(v.ruleId, v.reason)}
                aria-label={`${cap(vesetName(v.kind))}, ${onahWhen(v.start, v.onot[0]?.half ?? 'day', tzAt(v.start, z))}. Why?`}
                className="flex w-full items-center text-left"
                style={{ gap: 10, minHeight: 48, padding: '0 12px', borderTop: i ? '1px solid var(--border)' : undefined }}
              >
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--mk-onah)', flex: 'none' }} />
                <span className="min-w-0 flex-1 truncate" style={{ fontSize: 14, fontWeight: 600 }}>
                  {cap(vesetName(v.kind))}
                  {v.number ? ` · ${v.number}` : ''}
                </span>
                <span className="shrink-0" style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)' }}>
                  {onahWhen(v.start, v.onot[0]?.half ?? 'day', tzAt(v.start, z))}
                </span>
              </button>
            ))}
            {separation.map((x, i) => (
              <button
                key={`${x.abs}-${x.label}`}
                type="button"
                onClick={() => why(x.ruleId)}
                className="flex w-full items-center text-left"
                style={{ gap: 10, minHeight: 48, padding: '0 12px', borderTop: i || upcoming.length ? '1px solid var(--border)' : undefined }}
              >
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--mk-sep)', flex: 'none' }} />
                <span className="min-w-0 flex-1 truncate" style={{ fontSize: 14, fontWeight: 600 }}>{x.label}</span>
                <span className="shrink-0" style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)' }}>{dateBoth(x.abs)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {recent.length > 0 && (
        <div className="flex flex-col" style={{ gap: 8, marginTop: 4 }}>
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>{S.today.warnings}</h2>
          <Warnings list={recent} />
        </div>
      )}

    </div>
  )
}

/** "Why?" as the design draws it: a plain link that opens the rule and its sources. */
function WhyLink({ ruleId, note }: { ruleId: string; note?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        why(ruleId, note)
      }}
      aria-label={`${S.why} (${ruleId})`}
      className="shrink-0"
      style={{ height: 44, padding: '0 6px', border: 0, background: 'transparent', color: 'var(--accent-text)', font: '700 13px Inter, system-ui, sans-serif' }}
    >
      {S.why}
    </button>
  )
}

/** One half of a day in the strip: its status colour (faded when only expected), and a line along it for an onat perishah. */
function Half({ h, divider = false }: { h: StripHalf; divider?: boolean }) {
  return (
    <div
      className="relative"
      style={{
        height: '50%',
        background: h.expected ? EXPECTED_FILL : (TONE_VAR[h.kind] ?? 'var(--surface-3)'),
        borderTop: divider ? '1px solid var(--bg)' : undefined,
        boxSizing: 'border-box',
      }}
    >
      {h.onah && <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ height: 3, background: 'var(--mk-onah)' }} />}
    </div>
  )
}

/** Notes, one card per rule: eight missed bedikot are one note, not eight. */
function Warnings({ list }: { list: { at: number; ruleId: string; text: string }[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const groups = new Map<string, string[]>()
  for (const w of list) groups.set(w.ruleId, [...(groups.get(w.ruleId) ?? []), w.text])
  return (
    <>
      {[...groups].map(([ruleId, texts]) => (
        <Card key={ruleId}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="mk-dim text-[13.5px] leading-snug">{texts[0]}</p>
              {texts.length > 1 &&
                (open === ruleId ? (
                  texts.slice(1).map((t, i) => (
                    <p key={i} className="mk-dim mt-1 text-[13.5px] leading-snug">
                      {t}
                    </p>
                  ))
                ) : (
                  <button className="mk-why mt-2" onClick={() => setOpen(ruleId)}>
                    {texts.length - 1} more like it
                  </button>
                ))}
            </div>
            <WhyLink ruleId={ruleId} />
          </div>
        </Card>
      ))}
    </>
  )
}

function goFor(ruleId: string, cyc: Cycle | null) {
  if (ruleId.startsWith('H') || ruleId === 'D1') return openSheet({ kind: 'hefsek' })
  if (ruleId.startsWith('N') && cyc) return openSheet({ kind: 'bedikot', cycleId: cyc.id })
  if (ruleId.startsWith('M') && cyc) return openSheet({ kind: 'mikvah', cycleId: cyc.id })
  useMkUI.getState().setTab('onot')
}

function MikvahCard({ cycle }: { cycle: Cycle }) {
  const { zmanim: z, now } = useHer()
  const mk = cycle.mikvah!
  if (mk.withheld) {
    return (
      <Card tone="ask" onClick={() => openSheet({ kind: 'mikvah', cycleId: cycle.id })}>
        <AskBadge />
        <p className="mt-1 text-[14.5px]">Mikvah night is not shown until your rav answers.</p>
      </Card>
    )
  }
  const tz = tzAt(mk.at, z)
  return (
    <div className="mk-card flex items-center" style={{ padding: '12px 12px 12px 14px', borderRadius: 16, borderLeft: '4px solid var(--mk-mikvah)', gap: 10 }}>
      <div className="min-w-0 flex-1">
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: 'var(--mk-mikvah)' }}>MIKVAH NIGHT</div>
        <div style={{ marginTop: 2, fontSize: 17, fontWeight: 800 }}>{nightName(mk.abs)}</div>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-dim)' }}>
          After {time(mk.at, tz)} · {countdown(mk.at - now)}
        </div>
        {mk.moved.map((m, i) => (
          <p key={i} style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-dim)' }}>
            {S.mikvah.moved}: {m.reason}
          </p>
        ))}
        {mk.waitingOn.length > 0 && (
          <p className="mt-1">
            <AskBadge />
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => openSheet({ kind: 'mikvah', cycleId: cycle.id })}
        className="shrink-0"
        style={{ height: 44, padding: '0 14px', borderRadius: 22, border: '1px solid var(--text-faint)', background: 'transparent', color: 'var(--text)', font: '700 13px Inter, system-ui, sans-serif' }}
      >
        Preparation
      </button>
    </div>
  )
}
