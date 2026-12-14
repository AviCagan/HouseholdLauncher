import { Component, Suspense, use, type ErrorInfo, type ReactNode } from 'react'
import { Icon } from '@/components/primitives/Icon'
import { appById } from './registry'
import { appSupportedHere, useHasApp } from '@/store/useMember'
import { useLauncher } from '@/store/useLauncher'
import { fire } from '@/lib/haptics'
import { loadApp, peekApp } from './appModules'
import { NanoButton } from './nano/NanoButton'

/**
 * Renders whichever app is open, with the guards that every app shares.
 *
 * Three things are checked before an app's own code runs, and each has a
 * distinct answer because they are genuinely different problems: the app might
 * not exist any more, you might not be allowed to use it, or it might be
 * impossible on this device. Collapsing them into one "unavailable" screen is
 * what makes people retry the one case that will never work.
 *
 * Every app is its own chunk (see appModules.ts). When its code is already
 * here — the usual case, since the home screen fetches it in idle time and on
 * the press of a tile — it renders straight away; otherwise the app's own
 * paper colour holds the screen for the moment the chunk takes.
 */

/** What shows for the moment an app's code is still on its way: its own paper, no spinner. */
const PAPER: Record<string, string> = {
  things: 'var(--bg)',
  meals: '#fbf4e6',
  owe: '#eef4e4',
  medschool: '#02060c',
  watched: '#1b1410',
}

export function AppHost({ appId }: { appId: string }) {
  const app = appById(appId)
  const allowed = useHasApp(appId)
  const goHome = useLauncher((s) => s.goHome)

  if (!app) {
    return (
      <Fallback
        icon="grid"
        title="App not found"
        hint="It may have been removed in a newer version of the launcher."
      />
    )
  }

  if (!allowed) {
    return (
      <Fallback
        icon="lock"
        title={`No access to ${app.name}`}
        hint="Ask Avi or Jackie to turn this one on for you."
      />
    )
  }

  if (!appSupportedHere(app)) {
    return (
      <Fallback
        icon={app.icon}
        title={`${app.name} needs the Android app`}
        hint="This one only works in the Android build."
      />
    )
  }

  return (
    <>
      <LoadFailed appId={appId} name={app.name}>
        <Suspense fallback={<div className="h-full" style={{ background: PAPER[appId] ?? 'var(--bg)' }} />}>
          {appId === 'owe' ? (
            <AppFrame name={app.name} color={app.color} onBack={goHome}>
              <AppBody appId={appId} />
            </AppFrame>
          ) : (
            <AppBody appId={appId} />
          )}
        </Suspense>
      </LoadFailed>
      <NanoButton appId={appId} />
    </>
  )
}

/** The app itself: synchronous when its code is in, suspending only when it isn't. */
function AppBody({ appId }: { appId: string }) {
  const App = peekApp(appId) ?? use(loadApp(appId))
  return <App />
}

/**
 * A chunk that failed to arrive — offline on a first open, or a phone holding
 * an index.html from before an update whose files are gone. Said plainly,
 * with a retry that really fetches again (appModules forgets a failed load).
 */
class LoadFailed extends Component<{ appId: string; name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err: unknown, info: ErrorInfo) {
    console.error(`[app] ${this.props.appId} failed`, err, info.componentStack)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Fallback
        icon="grid"
        title={`Couldn't open ${this.props.name}`}
        hint="Check the connection and try again."
        action={{
          label: 'Try again',
          run: () => {
            loadApp(this.props.appId)
              .catch(() => {})
              .finally(() => this.setState({ failed: false }))
          },
        }}
      />
    )
  }
}

/**
 * Header with a way back to the home screen.
 *
 * Things brings its own chrome — a four-tab dock with no room for this — and
 * gets out via the hardware back button or a swipe instead. Every other app
 * gets the frame, so "how do I leave" is never a question.
 */
function AppFrame({
  name,
  color,
  onBack,
  children,
}: {
  name: string
  color: string
  onBack: () => void
  children: React.ReactNode
}) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-2 px-2 pb-1 pt-[max(var(--safe-top),0.5rem)] lg:px-6 lg:pt-5">
        <button
          onClick={() => {
            fire('tap')
            onBack()
          }}
          aria-label="Back to home"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full lg:hidden"
          style={{ color: 'var(--text-dim)' }}
        >
          <Icon name="back" size={21} strokeWidth={2.4} />
        </button>
        <h1 className="min-w-0 truncate text-[19px] font-bold tracking-tight lg:text-[24px]" style={{ color }}>
          {name}
        </h1>
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}

function Fallback({
  icon,
  title,
  hint,
  action,
}: {
  icon: Parameters<typeof Icon>[0]['name']
  title: string
  hint: string
  action?: { label: string; run: () => void }
}) {
  const goHome = useLauncher((s) => s.goHome)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-10 text-center">
      <span style={{ color: 'var(--text-faint)', opacity: 0.5 }}>
        <Icon name={icon} size={38} />
      </span>
      <h1 className="text-[19px] font-bold">{title}</h1>
      <p className="max-w-[290px] text-[13.5px]" style={{ color: 'var(--text-dim)' }}>
        {hint}
      </p>
      <button
        onClick={() => {
          fire('tap')
          if (action) action.run()
          else goHome()
        }}
        className="press mt-2 rounded-full px-5 py-3 text-[15px] font-semibold text-white"
        style={{ background: 'var(--accent)' }}
      >
        {action ? action.label : 'Back to home'}
      </button>
    </div>
  )
}
