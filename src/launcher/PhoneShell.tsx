import { useEffect, useRef, useState } from 'react'
import { Layer } from '@/components/shell/KeepAlive'
import { useLauncher } from '@/store/useLauncher'
import { useTiles } from '@/store/useMember'
import { MAX_WARM, mountedApps, nextAlive, stableOrder, withoutUnkept } from './alive'
import { loadApp, prefetchWhenIdle, whenIdle } from './appModules'
import { AppHost } from './AppHost'
import { Home } from './Home'

/**
 * The launcher on a phone: home, and the apps opened from it, stacked.
 *
 * Nothing is unmounted to go somewhere else. Home stays mounted under every
 * app; each app opened stays mounted (up to MAX_ALIVE, most recent first)
 * when you go back. Moving between them is a reveal plus a ~160 ms entrance
 * that never waits for the screen being left — see KeepAlive.tsx.
 *
 * A notification tapped for an app that is already alive rebuilds that app,
 * because every app reads its deep link when it mounts — and a deep link is
 * a request to be somewhere specific, which a kept state would contradict.
 *
 * Once home has painted and the phone is idle, the code for every tile on it
 * is fetched in tile order, and the first MAX_WARM apps are built hidden, so
 * the first open of the day is a reveal too.
 */

/** Apps never built ahead of time: Med School is out of this round's reach, the calendar is heavy and private. */
const NEVER_WARM = new Set(['medschool', 'mikvah'])

export function PhoneShell() {
  const screen = useLauncher((s) => s.screen)
  const current = screen.kind === 'app' ? screen.appId : null

  const [alive, setAlive] = useState<string[]>(() => (current ? [current] : []))
  // Derived during render (React's documented pattern for state that follows
  // a prop), so the app is mounted in the same commit that opens it.
  const nextList = nextAlive(alive, current)
  if (nextList !== alive) setAlive(nextList)

  // Deep links into an app already alive: remount it so it reads the link.
  const deepLink = useLauncher((s) => s.pendingDeepLink)
  const [epochs, setEpochs] = useState<Record<string, number>>({})
  const [seenLink, setSeenLink] = useState<typeof deepLink>(null)
  if (deepLink !== seenLink) {
    setSeenLink(deepLink)
    if (deepLink && current && alive.includes(current)) setEpochs((e) => ({ ...e, [current]: (e[current] ?? 0) + 1 }))
  }

  const tiles = useTiles()
  const onHome = tiles.filter((t) => !t.hidden && t.supported).map((t) => t.app.id)
  const homeKey = onHome.join(',')
  const [warm, setWarm] = useState<string[]>([])

  useEffect(() => {
    const ids = homeKey ? homeKey.split(',') : []
    const cancel = prefetchWhenIdle(ids)
    const first = ids.filter((id) => !NEVER_WARM.has(id)).slice(0, MAX_WARM)
    let live = true
    let stopWarm: (() => void) | null = null
    /*
      The first tile is the likeliest tap, and a quick one can come a second
      after launch: its code is fetched as soon as home's first frame is on
      screen (two animation frames), not on the idle schedule the others
      wait for. The warm apps are then built hidden at the next idle moment.
    */
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        Promise.all(first.map((id) => loadApp(id)))
          .then(() => {
            if (live) stopWarm = whenIdle(() => live && setWarm(first), 200)
          })
          .catch(() => {})
      })
    })
    return () => {
      live = false
      cancel()
      cancelAnimationFrame(raf)
      stopWarm?.()
    }
  }, [homeKey])

  const order = useRef<string[]>([])
  order.current = stableOrder(order.current, withoutUnkept(mountedApps(nextList, warm), current))

  return (
    <div className="relative min-h-0 flex-1">
      <Layer active={current === null} entrance="home">
        <Home />
      </Layer>
      {order.current.map((id) => (
        <Layer key={`${id}:${epochs[id] ?? 0}`} active={current === id} entrance="app">
          <AppHost appId={id} />
        </Layer>
      ))}
    </div>
  )
}
