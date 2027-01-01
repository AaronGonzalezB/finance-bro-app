import { useMemo, useState } from 'react'
import { useApp } from '../app-context'
import { Meter, PeriodNav, Segmented, StatusTag, SuggestionList } from '../components/ui'
import { periodOf, type Period } from '../lib/dates'
import { buildReport } from '../lib/report'
import { buildSuggestions } from '../lib/suggestions'

export function Evaluation() {
  const { data, today, money } = useApp()
  const [period, setPeriod] = useState<Period>(() => periodOf('month', today))
  const r = useMemo(() => buildReport(data, period, today), [data, period, today])
  const tips = useMemo(() => buildSuggestions(data, r), [data, r])

  const week = period.kind === 'week'
  // Marca cuánto del periodo ha pasado: la barra debería ir por ahí o antes.
  const pace = r.isCurrent && r.daysLeft > 0 ? r.elapsed / (r.elapsed + r.daysLeft) : undefined
  const savingTarget = r.goals.reduce((a, g) => a + (g.goal.monthlyTarget ?? 0), 0)
  const savingDone = r.goals.reduce((a, g) => a + Math.min(g.contributed, g.goal.monthlyTarget ?? 0), 0)
  const delta = r.previousExpenses === null ? null : r.expenses - r.previousExpenses
  const empty = r.income === 0 && r.expenses === 0 && r.saved === 0

  return (
    <>
      <header className="page-head">
        <h1>Evaluación</h1>
        <Segmented
          label="Periodo"
          options={[['week', 'Semana'], ['month', 'Mes']]}
          value={period.kind}
          onChange={(k) => setPeriod(periodOf(k, r.isCurrent ? today : period.end < today ? period.end : today))}
        />
        <PeriodNav period={period} onChange={setPeriod} max={today} />
      </header>

      <section className="card">
        <dl className="figures figures-4">
          <div>
            <dt>Gastos</dt>
            <dd>{money(r.expenses)}</dd>
            {delta !== null && delta !== 0 && (
              <small>{money(Math.abs(delta))} {delta > 0 ? 'más' : 'menos'} que el mes anterior{r.isCurrent ? ' a esta fecha' : ''}</small>
            )}
          </div>
          <div><dt>Ingresos</dt><dd>{money(r.income)}</dd></div>
          <div><dt>Ahorro</dt><dd>{money(r.saved)}</dd></div>
          <div><dt>Disponible</dt><dd>{money(r.available)}</dd><small>Ingresos menos gastos y ahorro</small></div>
        </dl>
      </section>

      {tips.length > 0 && (
        <section className="card">
          <h2>Recomendaciones</h2>
          <SuggestionList items={tips} />
        </section>
      )}

      <div className="columns">
        <section className="card">
          <header className="card-head">
            <h2>Gastos por categoría</h2>
            {r.budgetsTotal > 0 && <span className="muted">{r.budgetsMet} de {r.budgetsTotal} dentro del tope</span>}
          </header>
          {r.limit && (
            <div className="line line-total">
              <div className="line-head"><strong>{week ? 'Límite semanal (gastos variables)' : 'Límite mensual'}</strong><StatusTag status={r.limit.status} /></div>
              <Meter value={r.limit.spent} max={r.limit.budget} status={r.limit.status} label="Límite de gasto" marker={pace} />
              <p className="muted">{money(r.limit.spent)} de {money(r.limit.budget)}{r.limit.projected ? ` · a este ritmo: ${money(r.limit.projected)}` : ''}</p>
            </div>
          )}
          {r.lines.map((l) => (
            <div className="line" key={l.category.id}>
              <div className="line-head">
                <span><span aria-hidden="true">{l.category.emoji}</span> {l.category.name}</span>
                {week && l.category.fixed ? <span className="tag">Gasto fijo</span> : <StatusTag status={l.status} />}
              </div>
              {l.budget !== null && <Meter value={l.spent} max={l.budget} status={l.status} label={l.category.name} marker={l.category.fixed ? undefined : pace} />}
              <p className="muted">
                {money(l.spent)}{l.budget !== null && ` de ${money(l.budget)}`}
                {l.budget !== null && l.projected !== null && l.status !== 'over' && ` · a este ritmo: ${money(l.projected)}`}
              </p>
            </div>
          ))}
          {r.lines.length === 0 && (
            <p className="muted">{empty ? 'Sin gastos en este periodo.' : 'No hay gastos ni presupuestos en este periodo.'} <a href="#plan">Definir presupuestos</a></p>
          )}
          {pace !== undefined && r.budgetsTotal > 0 && <p className="muted note">La línea vertical marca cuánto {week ? 'de la semana' : 'del mes'} ha pasado.</p>}
        </section>

        <section className="card">
          <header className="card-head">
            <h2>Ahorro del mes</h2>
            {savingTarget > 0 && <span className="muted">{Math.floor((Math.max(0, savingDone) / savingTarget) * 100)} % cumplido</span>}
          </header>
          {r.goals.map(({ goal, contributed, total }) => {
            const met = goal.monthlyTarget !== null && contributed >= goal.monthlyTarget
            return (
              <div className="line" key={goal.id}>
                <div className="line-head">
                  <span><span aria-hidden="true">{goal.emoji}</span> {goal.name}</span>
                  {goal.monthlyTarget !== null && (met ? <StatusTag status="ok" /> : <span className="tag">Faltan {money(goal.monthlyTarget - contributed)}</span>)}
                </div>
                {goal.monthlyTarget !== null && <Meter value={contributed} max={goal.monthlyTarget} label={`Ahorro de ${goal.name}`} />}
                <p className="muted">
                  {money(contributed)}{goal.monthlyTarget !== null && ` de ${money(goal.monthlyTarget)}`} · acumulado: {money(total)}
                </p>
              </div>
            )
          })}
          {r.goals.length === 0 && <p className="muted">Todavía no tienes metas de ahorro. <a href="#plan">Crear una</a></p>}
        </section>
      </div>
    </>
  )
}
