import { lazy, Suspense, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '@/components/primitives/Icon'
import { useData } from '@/store/useData'
import { useCurrentMember } from '@/store/useMember'
import { appById } from '@/launcher/registry'
import { isConfigured } from '@/lib/env'
import { fire } from '@/lib/haptics'

/*
  The sheet (and with it the Supabase client and the animation library) is
  its own chunk, fetched on the first tap: the button rides along with every
  app from the first load, the sheet doesn't have to.
*/
const NanoSheet = lazy(() => import('./NanoSheet').then((m) => ({ default: m.NanoSheet })))

/**
 * The Nano button, floating over every app.
 *
 * It hands Nano a request with who's asking (written by the database, not
 * by this code), the app, the screen and the item that's open, and shows her
 * answer as she writes it. She may be unreachable: then it says so, and the
 * app carries on exactly as it would without her. Nothing in any app waits
 * on this.
 *
 * Shown only once the household has a Nano who is switched on.
 */
export function NanoButton({ appId }: { appId: string }) {
  const nano = useData((s) => s.nano)
  const me = useCurrentMember()
  const [open, setOpen] = useState(false)
  const app = appById(appId)

  if (!isConfigured() || !nano || nano.is_active === false || !me || !app) return null
  // The app draws its own, in its header (NanoHeaderButton below).
  if (app.nano.inHeader) return null

  return (
    <>
      <button
        type="button"
        onClick={() => {
          fire('tap')
          setOpen(true)
        }}
        aria-label="Ask Nano"
        className="press fixed right-4 z-40 grid h-11 w-11 place-items-center rounded-full text-white shadow-lg"
        style={{
          bottom: `calc(var(--safe-bottom, 0px) + ${app.nano.buttonBottom}px)`,
          background: 'linear-gradient(135deg, #ff7ac6, #7c5cff)',
          boxShadow: '0 6px 18px rgba(124, 92, 255, 0.35)',
        }}
      >
        <Icon name="sparkle" size={20} strokeWidth={2.2} />
      </button>
      {open && (
        <Suspense fallback={null}>
          <NanoSheet appId={appId} profileId={me.id} isPrivate={app.nano.private === true} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}

/**
 * The same button, for an app that puts it in its own header in its own
 * look (registry: `nano.inHeader`). Draws nothing until the household has a
 * Nano who is switched on, exactly like the floating one; `fallback` holds
 * the space meanwhile so the header doesn't shift when she appears.
 */
export function NanoHeaderButton({
  appId,
  className,
  style,
  label = 'Ask Nano',
  fallback = null,
  children,
}: {
  appId: string
  className?: string
  style?: CSSProperties
  label?: string
  fallback?: ReactNode
  children: ReactNode
}) {
  const nano = useData((s) => s.nano)
  const me = useCurrentMember()
  const [open, setOpen] = useState(false)
  const app = appById(appId)

  if (!isConfigured() || !nano || nano.is_active === false || !me || !app) return <>{fallback}</>

  return (
    <>
      <button
        type="button"
        onClick={() => {
          fire('tap')
          setOpen(true)
        }}
        aria-label={label}
        className={className}
        style={style}
      >
        {children}
      </button>
      {open && (
        <Suspense fallback={null}>
          <NanoSheet appId={appId} profileId={me.id} isPrivate={app.nano.private === true} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
