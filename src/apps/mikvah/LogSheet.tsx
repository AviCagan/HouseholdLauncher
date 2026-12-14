import { cycleAt, statusAt, type Cycle } from './engine'
import { openSheet, useMkUI } from './store'
import { S } from './strings'
import { Btn, type Tone } from './ui'
import { useHer } from './useMikvah'

/**
 * "+ Log" in the header (approved Dec 14 design): the same choices Today's
 * row of buttons used to offer, likeliest first for where she is now. Each
 * opens the sheet it always opened.
 */
export function LogSheet() {
  const { result, zmanim: z, stored: s, now } = useHer()
  const close = useMkUI((st) => st.close)
  const kind = result && z ? statusAt(result, now, z, s).kind : 'none'
  const cycle = result ? cycleAt(result, now) : null
  return (
    <div className="flex flex-col gap-2">
      {choices(kind, cycle).map((c) => (
        <Btn
          key={c.label}
          kind={c.tone === 'none' ? 'plain' : 'toned'}
          tone={c.tone}
          className="min-h-[52px]"
          onClick={() => {
            close()
            c.go()
          }}
        >
          {c.label}
        </Btn>
      ))}
    </div>
  )
}

function choices(kind: string, cycle: Cycle | null): { label: string; tone: Tone; go: () => void }[] {
  const a = S.today.actions
  const out: { label: string; tone: Tone; go: () => void }[] = []
  if (kind === 'none' || kind === 'tehorah') out.push({ label: a.flow, tone: 'waiting', go: () => openSheet({ kind: 'flow' }) })
  if (kind === 'waiting' || (cycle?.hefsek && !cycle.mochConfirmed)) out.push({ label: a.hefsek, tone: 'waiting', go: () => openSheet({ kind: 'hefsek' }) })
  if (cycle?.hefsek && (kind === 'counting' || kind === 'after_seven' || kind === 'mikvah')) {
    out.push({ label: a.bedikot, tone: 'counting', go: () => openSheet({ kind: 'bedikot', cycleId: cycle.id }) })
  }
  if (cycle?.mikvah && !cycle.mikvah.withheld) out.push({ label: a.mikvah, tone: 'mikvah', go: () => openSheet({ kind: 'mikvah', cycleId: cycle.id }) })
  out.push({ label: a.other, tone: 'none', go: () => openSheet({ kind: 'event' }) })
  return out
}
