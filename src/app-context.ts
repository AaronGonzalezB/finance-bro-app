import { createContext, useContext } from 'react'
import type { AppData, Category, Cents, DateKey, Goal, Transaction } from './lib/types'

export interface ToastMessage {
  text: string
  actionLabel?: string
  onAction?: () => void
}

/** Lo que se está editando en el diálogo abierto. */
export type Editing =
  | { kind: 'transaction'; tx: Transaction }
  | { kind: 'category'; category?: Category; type?: Category['kind']; name?: string; onSaved?: (c: Category) => void }
  | { kind: 'goal'; goal?: Goal; preset?: Pick<Goal, 'name' | 'emoji'> }

interface AppContextValue {
  data: AppData
  today: DateKey
  money: (cents: Cents) => string
  toast: (t: ToastMessage) => void
  edit: (e: Editing) => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp fuera de AppContext')
  return value
}
