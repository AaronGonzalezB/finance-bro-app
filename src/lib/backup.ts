import type { AppData, Transaction } from './types'

const APP = 'finance-bro-app'
const VERSION = 1

export const serializeBackup = (data: AppData) =>
  JSON.stringify({ app: APP, version: VERSION, exportedAt: new Date().toISOString(), data }, null, 2)

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => typeof v === 'string'
const bool = (v: unknown) => typeof v === 'boolean'
const int = (v: unknown) => Number.isSafeInteger(v)
const orNull = (check: (v: unknown) => boolean) => (v: unknown) => v === null || check(v)
const date = (v: unknown) => str(v) && /^\d{4}-\d{2}-\d{2}$/.test(v as string)
const month = (v: unknown) => str(v) && /^\d{4}-\d{2}$/.test(v as string)

const matches = (shape: Record<string, (v: unknown) => boolean>) => (v: unknown) =>
  isRec(v) && Object.entries(shape).every(([k, check]) => check(v[k]))

const isCategory = matches({
  id: str, name: str, emoji: str, kind: (v) => v === 'expense' || v === 'income',
  monthlyBudget: orNull(int), fixed: bool, fallback: bool, archived: bool, order: int,
})
const isGoal = matches({
  id: str, name: str, emoji: str, targetAmount: orNull(int), monthlyTarget: orNull(int),
  deadline: orNull(month), initialAmount: int, archived: bool,
})
const isTx = matches({
  id: str, type: (v) => v === 'expense' || v === 'income' || v === 'saving',
  amount: int, date, targetId: str, note: str, createdAt: int,
})
const isSettings = matches({ id: (v) => v === 'main', currency: str, monthlyLimit: orNull(int), lastBackupAt: orNull(int) })

/** Valida una copia antes de tocar los datos actuales. */
export function parseBackup(text: string): AppData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('El archivo no es una copia de seguridad válida.')
  }
  if (!isRec(raw) || raw.app !== APP || !isRec(raw.data)) throw new Error('El archivo no es una copia de Finance Bro.')
  if (raw.version !== VERSION) throw new Error('La copia es de una versión distinta de la app.')
  const d = raw.data
  const all = (list: unknown, check: (v: unknown) => boolean) => Array.isArray(list) && list.every(check)
  if (!all(d.categories, isCategory) || !all(d.goals, isGoal) || !all(d.transactions, isTx) || !isSettings(d.settings)) {
    throw new Error('La copia está incompleta o dañada. No se ha cambiado nada.')
  }
  return d as unknown as AppData
}

const TYPE_LABEL: Record<Transaction['type'], string> = { expense: 'Gasto', income: 'Ingreso', saving: 'Ahorro' }

function cell(value: string): string {
  // Evita que una hoja de cálculo ejecute una nota como si fuera una fórmula.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[";\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** CSV con punto y coma y coma decimal, como lo espera Excel en español. */
export function toCsv(data: AppData): string {
  const names = new Map([...data.categories, ...data.goals].map((x) => [x.id, x.name]))
  const rows = [...data.transactions]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((t) =>
      [t.date, TYPE_LABEL[t.type], cell(names.get(t.targetId) ?? ''), (t.amount / 100).toFixed(2).replace('.', ','), cell(t.note)].join(';'),
    )
  return '\ufeff' + ['Fecha;Tipo;Categoría o meta;Valor;Nota', ...rows].join('\r\n')
}
