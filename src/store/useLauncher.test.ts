import { beforeEach, describe, expect, it } from 'vitest'
import { useLauncher } from './useLauncher'

describe('the launcher back button with a lab open', () => {
  beforeEach(() => {
    useLauncher.setState({ screen: { kind: 'home' }, inboxOpen: false, settings: null, pendingDeepLink: null, lab: null })
  })

  it('opening a lab closes the sheets under it', () => {
    useLauncher.getState().openSettings('about')
    useLauncher.getState().openLab('vault')
    expect(useLauncher.getState()).toMatchObject({ lab: 'vault', settings: null, inboxOpen: false })
  })

  it('back closes the lab first, and leaves the screen under it alone', () => {
    useLauncher.getState().openApp('things')
    useLauncher.getState().openLab('vault')
    expect(useLauncher.getState().back()).toBe(true)
    expect(useLauncher.getState().lab).toBeNull()
    expect(useLauncher.getState().screen).toEqual({ kind: 'app', appId: 'things' })
  })

  it('on the home screen, back after the lab lets the phone have it', () => {
    useLauncher.getState().openLab('vault')
    expect(useLauncher.getState().back()).toBe(true)
    expect(useLauncher.getState().back()).toBe(false)
  })
})
