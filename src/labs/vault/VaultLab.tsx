import { useEffect, useRef, useState } from 'react'
import '@fontsource/saira-stencil-one/400.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import './vault.css'
import { useLauncher } from '@/store/useLauncher'
import { hapticsOff } from '@/lib/haptics'
import { vaultHaptics } from './haptics'

/**
 * The vault door test, over the whole launcher (Settings › About › Labs).
 *
 * A try-out of the password vault's front door before the vault itself is
 * built: the fingerprint reader in the wheel's grip, the turn, the bolts, and
 * the haptics in the real app. Nothing in it is real: the drawers behind the
 * door are sample entries, any six digits pass the PIN pad, and nothing is
 * saved or sent anywhere.
 *
 * The scene (three.js) is its own chunk, fetched when this opens. It fills a
 * div React never renders into, and everything it starts is stopped when this
 * closes: back, the close button, or leaving the screen.
 */
export function VaultLab() {
  const mount = useRef<HTMLDivElement>(null)
  const close = useLauncher((s) => s.closeLab)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    let dispose: (() => void) | undefined
    let cancelled = false
    import('./scene')
      .then(({ mountVault }) => {
        if (cancelled || !mount.current) return
        dispose = mountVault(mount.current, { haptics: vaultHaptics(hapticsOff()), onExit: close })
        setState('ready')
      })
      .catch(() => {
        if (!cancelled) setState('failed')
      })
    return () => {
      cancelled = true
      dispose?.()
    }
  }, [close])

  return (
    <div className="vlt" role="dialog" aria-modal="true" aria-label="Vault door test">
      <div ref={mount} className="vlt-mount" />
      {state === 'loading' && <div className="vlt-loading">Loading the door</div>}
      {state === 'failed' && (
        <div className="vlt-loading" style={{ flexDirection: 'column', gap: 18 }}>
          <span>Couldn't load the door</span>
          <button onClick={close} style={{ color: 'var(--amber)', letterSpacing: '.18em' }}>
            CLOSE
          </button>
        </div>
      )}
    </div>
  )
}
