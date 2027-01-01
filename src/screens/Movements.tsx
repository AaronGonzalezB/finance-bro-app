import { useState } from 'react'
import { useApp } from '../app-context'
import { PeriodNav, TxRow } from '../components/ui'
import { dayLabel, monthOf } from '../lib/dates'
import { inRange } from '../lib/report'

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export function Movements() {
  const { data, today, money } = useApp()
  const [period, setPeriod] = useState(() => monthOf(today))
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState('')

  const names = new Map([...data.categories, ...data.goals].map((x) => [x.id, x.name]))
  const inMonth = data.transactions.filter((t) => inRange(t, period.start, period.end))
  const present = new Set(inMonth.map((t) => t.targetId))
  if (target) present.add(target)
  const q = normalize(query.trim())
  const list = inMonth
    .filter((t) => !target || t.targetId === target)
    .filter((t) => !q || normalize(`${names.get(t.targetId) ?? ''} ${t.note}`).includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const days = Object.entries(Object.groupBy(list, (t) => t.date))

  return (
    <>
      <header className="page-head">
        <h1>Movimientos</h1>
        <PeriodNav period={period} onChange={setPeriod} max={today} />
      </header>
      <div className="filters">
        <input type="search" aria-label="Buscar" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Filtrar por categoría o meta" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">Todo</option>
          {[...data.categories, ...data.goals].filter((x) => present.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.emoji} {x.name}</option>)}
        </select>
      </div>
      {days.length === 0 && (
        <p className="empty">
          {inMonth.length > 0 ? 'Ningún movimiento coincide con la búsqueda.' : <>No hay movimientos este mes. <a href="#inicio">Registrar uno</a></>}
        </p>
      )}
      {days.map(([date, txs]) => {
        const spent = txs!.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0)
        return (
          <section key={date} className="card day">
            <header className="card-head">
              <h2>{dayLabel(date, today)}</h2>
              {spent > 0 && <span className="muted">Gastos: {money(spent)}</span>}
            </header>
            <ul className="tx-list">{txs!.map((t) => <TxRow key={t.id} tx={t} />)}</ul>
          </section>
        )
      })}
    </>
  )
}
