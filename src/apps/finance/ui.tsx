import type { ReactNode } from 'react'

/*
  The pieces of the Emerald skyline look that more than one screen draws.
  Colours come from finance.css's variables, so each piece follows the
  theme without knowing about it.
*/

/** The approved mockup's skyline, as drawn: towers, setbacks, spires. */
const SKYLINE =
  'M0 232V174h30V232z M30 232V148h22V232z M52 232V164h18V232z M70 232V114h26V232z M74 114L83.0 88L92 114z M96 232V140h20V232z M116 232V94h30V232z M121 94V82h20V94z M126 82V74h10V82z M146 232V124h24V232z M170 232V56h50V232z M176 56V42h38V56z M182 42V30h26V42z M187 30V20h16V30z M192.0 20L195.0 -10L198.0 20z M220 232V108h24V232z M244 232V82h30V232z M249 82V70h20V82z M254 70V62h10V70z M274 232V134h20V232z M294 232V102h28V232z M298 102L308.0 76L318 102z M322 232V144h22V232z M344 232V120h24V232z M349 120V108h14V120z M354 108V100h4V108z M368 232V160h22V232z'

const STARS: [number, number, number][] = [
  [28, 18, 1], [66, 40, 0.8], [120, 14, 1.1], [238, 22, 0.9], [300, 12, 1], [352, 36, 0.8], [380, 64, 0.9], [12, 70, 0.7],
]

/** Behind the whole app: the gold city and its stars (emerald and starless by day). */
export function Skyline({ id = 'fin-sky', height = 240 }: { id?: string; height?: number }) {
  return (
    <svg
      aria-hidden="true"
      width="100%"
      height={height}
      viewBox="0 0 390 240"
      preserveAspectRatio="xMidYMin meet"
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="fin-sky-a" />
          <stop offset="1" className="fin-sky-b" />
        </linearGradient>
      </defs>
      <g className="fin-stars">
        {STARS.map(([cx, cy, r]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
        ))}
      </g>
      <path fill={`url(#${id})`} d={SKYLINE} />
    </svg>
  )
}

/** The vault plaque: a gold double frame under a stepped pediment. */
export function VaultFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fin-frame" role="group" aria-label={label}>
      <svg
        aria-hidden="true"
        width="92"
        height="20"
        viewBox="0 0 92 20"
        style={{ position: 'absolute', left: '50%', top: -20, transform: 'translateX(-50%)' }}
      >
        <path className="fin-pediment" d="M0 19.5H92M12 19.5V12h12V6h44v6h12v7.5" strokeWidth="1.5" />
        <path className="fin-pediment" d="M46 6V0" strokeWidth="1.5" />
      </svg>
      <div className="fin-frame-inner" style={{ padding: '16px 10px 12px', textAlign: 'center' }}>
        {children}
      </div>
    </div>
  )
}

/** The gold diamond with its "!", as on the alert band. */
export function Diamond({ mark = '!' }: { mark?: string }) {
  return (
    <span aria-hidden="true" className="fin-diamond">
      <span>{mark}</span>
    </span>
  )
}

/** A small-capitals heading in Poiret One. */
export function Caps({ children, size = 13, spacing = 0.16, className = '' }: { children: ReactNode; size?: number; spacing?: number; className?: string }) {
  return (
    <span className={`fin-caps ${className}`} style={{ fontSize: size, letterSpacing: `${spacing}em` }}>
      {children}
    </span>
  )
}

/** A quiet card for the states with nothing to count: empty, loading, offline, not set up. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="fin-dashed" style={{ margin: '18px 16px 0', padding: '14px 14px 13px' }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
      {children && (
        <div className="fin-dim" style={{ marginTop: 4, fontSize: 13, fontWeight: 500, lineHeight: 1.4 }}>
          {children}
        </div>
      )}
    </div>
  )
}
