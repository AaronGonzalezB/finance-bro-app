import type { DateKey } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

export const toKey = (d: Date): DateKey => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Mediodía local: evita saltos de día por cambios de horario. */
export function fromKey(key: DateKey): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y!, m! - 1, d!, 12)
}

export const todayKey = () => toKey(new Date())

export function addDays(key: DateKey, n: number): DateKey {
  const d = fromKey(key)
  d.setDate(d.getDate() + n)
  return toKey(d)
}

/** Días de a hasta b (0 si son el mismo día). */
export const diffDays = (a: DateKey, b: DateKey) =>
  Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86_400_000)

export function daysInMonth(key: DateKey): number {
  const d = fromKey(key)
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
}

/** Meses de a hasta b usando solo la parte YYYY-MM. */
export function diffMonths(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number)
  const [by, bm] = b.split('-').map(Number)
  return (by! - ay!) * 12 + (bm! - am!)
}

export interface Period {
  kind: 'week' | 'month'
  start: DateKey
  end: DateKey
}

export function monthOf(key: DateKey): Period {
  const prefix = key.slice(0, 7)
  return { kind: 'month', start: `${prefix}-01`, end: `${prefix}-${pad(daysInMonth(key))}` }
}

/** Semana de lunes a domingo. */
export function weekOf(key: DateKey): Period {
  const start = addDays(key, -((fromKey(key).getDay() + 6) % 7))
  return { kind: 'week', start, end: addDays(start, 6) }
}

export const periodOf = (kind: Period['kind'], key: DateKey) => (kind === 'week' ? weekOf(key) : monthOf(key))

export const shiftPeriod = (p: Period, dir: 1 | -1) =>
  periodOf(p.kind, dir === 1 ? addDays(p.end, 1) : addDays(p.start, -1))

const fmt = (key: DateKey, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es', o).format(fromKey(key))
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function periodLabel(p: Period): string {
  if (p.kind === 'month') return capital(fmt(p.start, { month: 'long', year: 'numeric' }))
  const sameMonth = p.start.slice(0, 7) === p.end.slice(0, 7)
  return `${fmt(p.start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${fmt(p.end, { day: 'numeric', month: 'short', year: 'numeric' })}`
}

export function dayLabel(key: DateKey, today: DateKey): string {
  if (key === today) return 'Hoy'
  if (key === addDays(today, -1)) return 'Ayer'
  return capital(fmt(key, { weekday: 'long', day: 'numeric', month: 'long' }))
}

export const monthName = (key: string) => fmt(`${key.slice(0, 7)}-01`, { month: 'long', year: 'numeric' })
