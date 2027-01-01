/** Todos los importes se guardan como enteros en centésimas (1 peso = 100). */
export type Cents = number
/** Fecha local en formato YYYY-MM-DD. */
export type DateKey = string

export type TxType = 'expense' | 'income' | 'saving'

export interface Category {
  id: string
  name: string
  emoji: string
  kind: 'expense' | 'income'
  monthlyBudget: Cents | null
  /** Gasto fijo (arriendo, servicios): no se evalúa por semana ni se proyecta. */
  fixed: boolean
  /** Categoría comodín ("Otros"): la app ayuda a mantenerla pequeña. */
  fallback: boolean
  archived: boolean
  order: number
}

export interface Goal {
  id: string
  name: string
  emoji: string
  targetAmount: Cents | null
  monthlyTarget: Cents | null
  /** Mes límite en formato YYYY-MM. */
  deadline: string | null
  initialAmount: Cents
  archived: boolean
}

export interface Transaction {
  id: string
  type: TxType
  /** Positivo, salvo en 'saving', donde un valor negativo es un retiro. */
  amount: Cents
  date: DateKey
  /** Id de categoría (expense, income) o de meta (saving). */
  targetId: string
  note: string
  createdAt: number
}

export interface Settings {
  id: 'main'
  currency: string
  monthlyLimit: Cents | null
  lastBackupAt: number | null
}

export interface AppData {
  categories: Category[]
  goals: Goal[]
  transactions: Transaction[]
  settings: Settings
}
