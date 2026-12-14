import { createContext, useContext } from 'react'

/**
 * Whether the screen a component is in is the one on screen — false while it
 * is kept alive behind another (see KeepAlive.tsx). Its own module so the
 * layer component file exports components only.
 */
export const ShownContext = createContext(true)

export const useShown = (): boolean => useContext(ShownContext)
