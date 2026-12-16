import { lazy, Suspense, useEffect, useState } from 'react'
import { Toaster, toast } from 'sonner'
import { App as CapApp } from '@capacitor/app'
import { PulseLayer } from './components/feedback/PulseLayer'
import { Icon } from './components/primitives/Icon'
import { PhoneShell } from './launcher/PhoneShell'
import { useData } from './store/useData'
import {
  applySettings,
  ensureMemberSettings,
  ensureSeeded,
  useProfile,
  useSettings,
} from './store/useProfile'
import { useLauncher } from './store/useLauncher'
import { isConfigured } from './lib/env'
import { clearCache, deferredAdapter } from './data/cache'
import { startCleanup } from './lib/cleanup'
import {
  ensurePushRegistered,
  goLive,
  hasSession,
  liveAdapter,
  savedCopyAtBoot,
  startCacheWriter,
  whoAmI,
} from './launcher/live'
import { errorMessage, withRetry } from './lib/errors'
import { isNative } from './lib/platform'
import { useDesktop } from './lib/useDesktop'
import { itemIdFromUrl } from './apps/inventory/links'
import { listenForRestoredScan, type ScannedPdf } from './apps/inventory/scanner'

/*
  Everything that isn't the home screen loads on demand: the sign-in screens
  (needed once per device), the laptop layout, and the two launcher sheets,
  which are mounted the first time they're opened and fetched in idle time
  before that (see the effect in App). The apps themselves are split in
  launcher/appModules.ts.
*/
function named<M, K extends keyof M>(load: () => Promise<M>, key: K) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(() => load().then((m) => ({ default: m[key] as Extract<M[K], React.ComponentType<any>> })))
}
const loadCodeGate = () => import('./launcher/CodeGate')
const loadProfileSelect = () => import('./components/shell/ProfileSelect')
const loadDesktop = () => import('./launcher/DesktopShell')
const loadInbox = () => import('./launcher/NotificationCenter')
const loadSettings = () => import('./launcher/settings/SettingsSheet')
const CodeGate = named(loadCodeGate, 'CodeGate')
const ProfileSelect = named(loadProfileSelect, 'ProfileSelect')
const DesktopShell = named(loadDesktop, 'DesktopShell')
const NotificationCenter = named(loadInbox, 'NotificationCenter')
const SettingsSheet = named(loadSettings, 'SettingsSheet')
// The vault door test (Settings › About › Labs): its own chunk, three.js and all, fetched only when opened.
const VaultLab = named(() => import('./labs/vault/VaultLab'), 'VaultLab')

/** True from the first time `value` is true. Mounts a sheet on first use and keeps it. */
function useOnceTrue(value: boolean): boolean {
  const [seen, setSeen] = useState(value)
  if (value && !seen) setSeen(true)
  return seen || value
}

/**
 * Boot is an explicit state machine rather than a set of independent flags.
 *
 * The blank screen after entering a code came from exactly that: unlocking
 * flipped `locked` to false while `ready` was still true from a local-adapter
 * init, so the home screen rendered against an empty local database. And any
 * failure while swapping in the real adapter left `ready` false forever, which
 * is why only a restart recovered it.
 */
type Boot = 'loading' | 'locked' | 'ready' | 'error'

export default function App() {
  const profiles = useData((s) => s.profiles)
  const profileId = useProfile((s) => s.profileId)
  const settings = useSettings()
  const screen = useLauncher((s) => s.screen)
  const inboxUsed = useOnceTrue(useLauncher((s) => s.inboxOpen))
  const settingsUsed = useOnceTrue(useLauncher((s) => s.settings !== null))
  const lab = useLauncher((s) => s.lab)
  const desktop = useDesktop()
  const [boot, setBoot] = useState<Boot>('loading')
  const [bootError, setBootError] = useState<string | null>(null)

  /**
   * Finish signing in: bring the real data up, then work out who we are.
   *
   * `identify` is skipped when the caller already knows — redeeming a code
   * returns the member it belongs to, so asking the server again would be a
   * second round trip for an answer we were just handed.
   */
  async function enter(knownProfileId: string | null, identify: boolean) {
    await withRetry(() => goLive())
    await withRetry(() => ensureSeeded())
    startCleanup()

    if (knownProfileId) {
      await useProfile.getState().selectProfile(knownProfileId)
      await ensureMemberSettings(knownProfileId)
    } else if (identify) {
      /*
        Resolve a session that was persisted from a previous launch.

        A member's session carries no member id the client can read, so the
        server is asked once per cold start. A legacy shared session answers
        with no profile at all, which is the case that falls through to the
        tap-your-name screen below — that is the only remaining path where
        "who am I" is a choice rather than a fact.
      */
      const me = await whoAmI()
      if (me.ok && me.data.profile) {
        await useProfile.getState().selectProfile(me.data.profile.id)
        await ensureMemberSettings(me.data.profile.id)
      }
    }

    startCacheWriter()
    setBoot('ready')
  }

  /**
   * The live load, run behind a screen already drawn from the saved copy.
   *
   * A session that no longer holds sends the phone back to the code screen,
   * with the copy deleted. Any other failure (offline, a slow network) leaves
   * the copy on screen, says so once, and tries again when the connection
   * comes back — rather than replacing a working screen with an error.
   */
  async function refreshBehind() {
    try {
      if (!(await hasSession())) {
        await clearCache()
        window.location.reload()
        return
      }
      await enter(null, true)
    } catch (err) {
      console.error('[boot] live load behind the saved copy failed', err)
      useData.setState({ connection: 'offline' })
      toast("Can't reach the household right now — showing what this phone saved.")
      window.addEventListener('online', () => void refreshBehind(), { once: true })
    }
  }

  async function start() {
    setBoot('loading')
    setBootError(null)
    // Start fetching the backend's client now, alongside reading this phone's
    // saved state: every configured start needs it, and waiting until it is
    // asked for put its download in line behind everything else.
    if (isConfigured()) liveAdapter().catch(() => {})
    try {
      await useProfile.getState().hydrate()

      if (!isConfigured()) {
        // No credentials: the local adapter IS the backend, not a stub.
        await useData.getState().init()
        await ensureSeeded()
        startCleanup()
        setBoot('ready')
        return
      }

      /*
        Signed in before, with a saved copy for this member, sign-in and
        household: draw it now and load the live data behind it. Writes made
        in the meantime wait for the live adapter (deferredAdapter), so
        nothing lands on the device-only fallback by mistake. No session on
        the device means the copy is deleted instead (savedCopyAtBoot).
      */
      const cached = await savedCopyAtBoot(useProfile.getState().profileId)
      if (cached) {
        useData.getState().hydrate(cached)
        useData.setState({ adapter: deferredAdapter(liveAdapter()) })
        setBoot('ready')
        void refreshBehind()
        return
      }

      // Configured but no session yet → a code is owed once on this device.
      if (!(await hasSession())) {
        setBoot('locked')
        return
      }

      await enter(null, true)
    } catch (err) {
      console.error('[boot]', err)
      setBootError(errorMessage(err))
      setBoot('error')
    }
  }

  useEffect(() => {
    void start()
  }, [])

  // Theme, accent, font scale and haptic config are CSS variables + module
  // state, so a settings change costs a variable write, not a re-render.
  useEffect(() => {
    applySettings(settings)
  }, [settings])

  /*
    The Android hardware back button.

    Without this, back closes the whole app from anywhere — including from
    inside an app with a sheet open, which is the moment it is most likely to
    be pressed and least likely to be meant. `back()` returns false only at the
    home screen with nothing over it, and that is the one case where letting
    the OS have the press is right.
  */
  useEffect(() => {
    if (!isNative()) return
    const listener = CapApp.addListener('backButton', () => {
      if (!useLauncher.getState().back()) void CapApp.exitApp()
    })
    return () => {
      void listener.then((l) => l.remove())
    }
  }, [])

  // The launcher's own sheets, fetched once the phone is idle after boot, so
  // the first tap on the bell or the gear doesn't wait on the network.
  useEffect(() => {
    if (boot !== 'ready') return
    // After the home screen has settled and the apps' own code has had its turn.
    const timer = window.setTimeout(() => {
      const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 0))
      idle(() => {
        void loadSettings()
        void loadInbox()
      })
    }, 4000)
    return () => window.clearTimeout(timer)
  }, [boot])

  // Silently confirms push registration on every launch when OS permission is
  // already granted — no prompt shown either way.
  useEffect(() => {
    if (boot !== 'ready' || !profileId || !isConfigured()) return
    void ensurePushRegistered(profileId).catch(() => {})
  }, [boot, profileId])

  /*
    A scanned Inventory label.

    The QR code on a label is this site's address with ?item=<id> on the end.
    A phone camera opens it in the browser — or, in the Android app, Android
    hands it over as an app link. Either way it waits here until sign-in is
    done (a first scan on a new phone meets the code screen first) and then
    opens Inventory on that item.
  */
  const [linkedItem, setLinkedItem] = useState<string | null>(() => itemIdFromUrl(window.location.href))
  useEffect(() => {
    if (!isNative()) return
    const listener = CapApp.addListener('appUrlOpen', ({ url }) => {
      const id = itemIdFromUrl(url)
      if (id) setLinkedItem(id)
    })
    return () => {
      void listener.then((l) => l.remove())
    }
  }, [])
  /*
    A paperwork scan that finished after Android shut the app down behind
    Google's scanner (it does, to free memory for the camera). The app has
    just started again; once it's signed in, Inventory opens on the item and
    files the scan.
  */
  const [restoredScan, setRestoredScan] = useState<{ itemId: string; scan: ScannedPdf } | null>(null)
  useEffect(() => {
    if (!isNative()) return
    return listenForRestoredScan((itemId, scan) => setRestoredScan({ itemId, scan }))
  }, [])
  useEffect(() => {
    if (!restoredScan || boot !== 'ready' || !profileId) return
    useLauncher.getState().openApp('inventory', { id: restoredScan.itemId, scan: restoredScan.scan })
    setRestoredScan(null)
  }, [restoredScan, boot, profileId])

  useEffect(() => {
    if (!linkedItem || boot !== 'ready' || !profileId) return
    useLauncher.getState().openApp('inventory', { id: linkedItem })
    setLinkedItem(null)
    // Out of the address bar, so a reload doesn't reopen it and a copied
    // link is the plain one.
    const url = new URL(window.location.href)
    if (url.searchParams.has('item')) {
      url.searchParams.delete('item')
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
    }
  }, [linkedItem, boot, profileId])

  if (boot === 'locked') {
    return (
      <Suspense fallback={null}>
        <CodeGate
          // Only leave the gate once the real data is actually loaded, so the
          // home screen never renders against an empty database.
          onUnlocked={async (id) => {
            try {
              await enter(id, false)
            } catch (err) {
              console.error('[unlock]', err)
              setBootError(errorMessage(err))
              setBoot('error')
            }
          }}
        />
        <PulseLayer />
      </Suspense>
    )
  }

  if (boot === 'error') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
        <h1 className="text-[20px] font-bold">Couldn't connect</h1>
        <p className="text-[14px]" style={{ color: 'var(--text-dim)' }}>
          {bootError ?? 'Something went wrong reaching the household.'}
        </p>
        <button
          onClick={() => void start()}
          className="rounded-full px-5 py-3 text-[15px] font-semibold text-white"
          style={{ background: 'var(--accent)' }}
        >
          Try again
        </button>
      </div>
    )
  }

  if (boot === 'loading') {
    return <div className="grid h-full place-items-center" style={{ color: 'var(--text-faint)' }} />
  }

  /*
    Tap-your-name, for two situations only: running with no backend at all, and
    a legacy shared session that predates personal codes. A member who signed
    in with their own code never sees this — their code already said who they
    are, and offering the choice would let anyone holding one guest code browse
    as somebody else.
  */
  if (!profileId) {
    return (
      <Suspense fallback={null}>
        <ProfileSelect
          profiles={profiles}
          onSelect={(id) => void useProfile.getState().selectProfile(id)}
        />
        <PulseLayer />
      </Suspense>
    )
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {!isConfigured() && <LocalModeBanner />}

      {/* A wide window gets the sidebar and the dashboard; a phone keeps the
          grid and one screen at a time. Same stores, same apps underneath. */}
      {desktop ? (
        <Suspense fallback={<div className="flex-1" />}>
          <DesktopShell screen={screen} />
        </Suspense>
      ) : (
        <PhoneShell />
      )}

      <Suspense fallback={null}>
        {inboxUsed && <NotificationCenter />}
        {settingsUsed && <SettingsSheet />}
      </Suspense>
      {/* Its own boundary: suspending the one above would hide the settings
          sheet mid-way through closing and leave it stuck on screen. */}
      <Suspense fallback={null}>{lab === 'vault' && <VaultLab />}</Suspense>
      <PulseLayer />
      <Toaster
        // Bottom-right on a laptop, where a toast under the pointer's usual
        // resting place is less in the way than one across the top.
        position={desktop ? 'bottom-right' : 'top-center'}
        /*
          Both, and the second one is the one that matters.

          Under 600px wide — every phone this app runs on — sonner ignores
          `offset` completely and lays the toaster out from `--mobile-offset-*`
          instead, which defaults to a flat 16px. So the inset-aware offset
          below was correct and simply never applied on the devices it was
          written for, and the toast kept landing on the Dynamic Island.
        */
        offset="calc(var(--safe-top) + 54px)"
        mobileOffset={{ top: 'calc(var(--safe-top) + 16px)' }}
        toastOptions={{
          style: {
            background: 'var(--surface-3)',
            color: 'var(--text)',
            border: '1px solid var(--border)',
          },
        }}
      />
    </div>
  )
}

/**
 * Shown only when Supabase credentials are absent. The app is fully functional
 * in this state — it just isn't shared yet — so the message says that plainly
 * rather than presenting as an error.
 */
function LocalModeBanner() {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed) return null

  return (
    <div
      className="mx-3 mt-[max(var(--safe-top),0.5rem)] flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2"
      style={{ background: 'var(--surface-3)', border: '1px solid var(--border)' }}
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: 'var(--warn)' }} />
      <span className="flex-1 text-[12px]" style={{ color: 'var(--text-dim)' }}>
        {import.meta.env.VITE_SAMPLE_DATA === '1'
          ? 'Preview with made-up sample data — nothing syncs'
          : 'On this device only — not syncing yet'}
      </span>
      <button onClick={() => setDismissed(true)} aria-label="Dismiss" style={{ color: 'var(--text-faint)' }}>
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}
