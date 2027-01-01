import { useMemo } from 'react'
import { useApp } from '../app-context'
import { QuickEntry } from '../components/QuickEntry'
import { Meter, StatusTag, SuggestionList, TxRow } from '../components/ui'
import { monthOf, periodLabel, weekOf } from '../lib/dates'
import { buildReport } from '../lib/report'
import { buildSuggestions } from '../lib/suggestions'

export function Home() {
  const { data, today, money } = useApp()
  const { month, tips } = useMemo(() => {
    const month = buildReport(data, monthOf(today), today)
    const week = buildReport(data, weekOf(today), today)
    const monthly = buildSuggestions(data, month)
    const weekly = buildSuggestions(data, week).filter((s) => s.id === 'week-limit')
    return { month, tips: [...monthly.filter((s) => s.severity !== 'good'), ...weekly, ...monthly.filter((s) => s.severity === 'good')] }
  }, [data, today])
  const recent = [...data.transactions].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5)

  return (
    <div className="home">
      <h1 className="sr-only">Registrar</h1>
      <QuickEntry />
      <div className="stack">
        <section className="card">
          <header className="card-head">
            <h2>{periodLabel(month.period)}</h2>
            {month.limit && <StatusTag status={month.limit.status} />}
          </header>
          <dl className="figures figures-3">
            <div><dt>Gastos</dt><dd>{money(month.expenses)}</dd></div>
            <div><dt>Ingresos</dt><dd>{money(month.income)}</dd></div>
            <div><dt>Ahorro</dt><dd>{money(month.saved)}</dd></div>
          </dl>
          {month.limit && (
            <>
              <p className="muted">Límite de gasto: {money(month.limit.spent)} de {money(month.limit.budget)}</p>
              <Meter value={month.limit.spent} max={month.limit.budget} status={month.limit.status} label="Límite de gasto mensual" />
              </>
          )}
        </section>
        {tips.length > 0 && (
          <section className="card">
            <header className="card-head">
              <h2>Para tener en cuenta</h2>
              {tips.length > 2 && <a href="#evaluacion">Ver las {tips.length}</a>}
            </header>
            <SuggestionList items={tips.slice(0, 2)} />
          </section>
        )}
        <section className="card">
          <header className="card-head">
            <h2>Últimos registros</h2>
            {recent.length > 0 && <a href="#movimientos">Ver todos</a>}
          </header>
          {recent.length > 0
            ? <ul className="tx-list">{recent.map((t) => <TxRow key={t.id} tx={t} />)}</ul>
            : <p className="muted">Aquí aparecerán tus movimientos. Escribe un valor y toca una categoría para registrar el primero.</p>}
        </section>
      </div>
    </div>
  )
}
