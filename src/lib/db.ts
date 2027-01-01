import Dexie, { type EntityTable } from 'dexie'
import { guessCurrency } from './money'
import type { AppData, Category, Goal, Settings, Transaction } from './types'

export const db = new Dexie('finance-bro') as Dexie & {
  categories: EntityTable<Category, 'id'>
  goals: EntityTable<Goal, 'id'>
  transactions: EntityTable<Transaction, 'id'>
  settings: EntityTable<Settings, 'id'>
}

db.version(1).stores({
  categories: 'id',
  goals: 'id',
  transactions: 'id, date, targetId',
  settings: 'id',
})

/** crypto.randomUUID no existe al abrir la app por http desde el celular. */
export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')

type Seed = [id: string, emoji: string, name: string, flag?: 'fixed' | 'fallback']

const EXPENSES: Seed[] = [
  ['mercado', '🛒', 'Mercado'],
  ['restaurantes', '🍽️', 'Restaurantes'],
  ['transporte', '🚌', 'Transporte'],
  ['cafe', '☕', 'Café y antojos'],
  ['hogar', '🛋️', 'Hogar'],
  ['salud', '💊', 'Salud'],
  ['entretenimiento', '🎬', 'Entretenimiento'],
  ['vivienda', '🏠', 'Vivienda', 'fixed'],
  ['servicios', '💡', 'Servicios públicos', 'fixed'],
  ['internet', '📱', 'Internet y celular', 'fixed'],
  ['suscripciones', '🔁', 'Suscripciones', 'fixed'],
  ['creditos', '💳', 'Créditos y cuotas', 'fixed'],
  ['seguros', '☂️', 'Seguros', 'fixed'],
  ['educacion', '📚', 'Educación'],
  ['ropa', '👕', 'Ropa'],
  ['cuidado', '💇', 'Cuidado personal'],
  ['deporte', '🏋️', 'Deporte'],
  ['mascotas', '🐾', 'Mascotas'],
  ['regalos', '🎁', 'Familia y regalos'],
  ['viajes', '✈️', 'Viajes'],
  ['impuestos', '🧾', 'Impuestos'],
  ['comisiones', '🏦', 'Comisiones bancarias'],
  ['otros', '📦', 'Otros', 'fallback'],
]

const INCOMES: Seed[] = [
  ['salario', '💼', 'Salario'],
  ['independiente', '💻', 'Trabajo independiente'],
  ['ventas', '🏷️', 'Ventas'],
  ['rendimientos', '📈', 'Rendimientos'],
  ['reembolsos', '↩️', 'Reembolsos'],
  ['otros-ingresos', '📥', 'Otros ingresos', 'fallback'],
]

const seed = (kind: Category['kind'], list: Seed[]): Category[] =>
  list.map(([id, emoji, name, flag], order) => ({
    id, name, emoji, kind, order,
    monthlyBudget: null,
    fixed: flag === 'fixed',
    fallback: flag === 'fallback',
    archived: false,
  }))

export const defaultData = (): AppData => ({
  categories: [...seed('expense', EXPENSES), ...seed('income', INCOMES)],
  goals: [],
  transactions: [],
  settings: { id: 'main', currency: guessCurrency(), monthlyLimit: null, lastBackupAt: null },
})

db.on('populate', () => {
  const data = defaultData()
  db.categories.bulkAdd(data.categories)
  db.settings.add(data.settings)
})

export const loadData = (): Promise<AppData> =>
  db.transaction('r', db.categories, db.goals, db.transactions, db.settings, async () => ({
    categories: (await db.categories.toArray()).sort((a, b) => a.order - b.order),
    goals: await db.goals.toArray(),
    transactions: await db.transactions.toArray(),
    settings: (await db.settings.get('main')) ?? defaultData().settings,
  }))

/** Sustituye todo en una sola transacción: o se aplica entero o no cambia nada. */
export const replaceData = (data: AppData) =>
  db.transaction('rw', db.categories, db.goals, db.transactions, db.settings, async () => {
    await Promise.all([db.categories.clear(), db.goals.clear(), db.transactions.clear(), db.settings.clear()])
    await db.categories.bulkAdd(data.categories)
    await db.goals.bulkAdd(data.goals)
    await db.transactions.bulkAdd(data.transactions)
    await db.settings.add(data.settings)
  })
