import { create } from 'zustand'
import { NO_FILTER, type LedgerFilter } from './model'

/**
 * Where Finance is: the section on show, the ledger's search and filters,
 * and the sheet that's open. A store rather than component state so a card
 * on the Vault can open the Ledger already filtered to its account, and a
 * notification can land on Alerts.
 */
export type FinTab = 'vault' | 'ledger' | 'month' | 'alerts'

export type FinSheet =
  | { kind: 'transaction'; id: string }
  | { kind: 'account'; id: string }
  | { kind: 'lines' }
  | null

interface FinUI {
  tab: FinTab
  filter: LedgerFilter
  sheet: FinSheet
  showHidden: boolean
  setTab: (tab: FinTab) => void
  setFilter: (patch: Partial<LedgerFilter>) => void
  open: (sheet: FinSheet) => void
  close: () => void
  setShowHidden: (on: boolean) => void
}

export const useFinUI = create<FinUI>((set) => ({
  tab: 'vault',
  filter: NO_FILTER,
  sheet: null,
  showHidden: false,
  setTab: (tab) => set({ tab }),
  setFilter: (patch) => set((s) => ({ filter: { ...s.filter, ...patch } })),
  open: (sheet) => set({ sheet }),
  close: () => set({ sheet: null }),
  setShowHidden: (on) => set({ showHidden: on }),
}))
