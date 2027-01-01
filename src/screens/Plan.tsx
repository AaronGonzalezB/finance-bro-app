import { useState } from 'react'
import { useApp } from '../app-context'
import { Icon } from '../components/Icon'
import { MoneyInput } from '../components/MoneyInput'
import { Meter } from '../components/ui'
import { monthName, monthOf } from '../lib/dates'
import { db } from '../lib/db'
import { goalTotal, inRange } from '../lib/report'
import type { Category, Cents } from '../lib/types'

const PRESETS = [
  { emoji: '🛟', name: 'Fondo de emergencia' },
  { emoji: '🏖️', name: 'Vacaciones' },
  { emoji: '🧾', name: 'Impuestos' },
  { emoji: '🌱', name: 'Inversión a largo plazo' },
  { emoji: '📊', name: 'Trading' },
]

/** Importe editable en la lista: se guarda al salir del campo o con Enter. */
function InlineMoney({ value, onSave, label }: { value: Cents | null; onSave: (v: Cents | null) => void; label: string }) {
  const [draft, setDraft] = useState(value)
  const [saved, setSaved] = useState(value)
  if (saved !== value) {
    setSaved(value)
    setDraft(value)
  }
  return (
    <MoneyInput
      aria-label={label}
      placeholder="Sin tope"
      value={draft}
      onChange={setDraft}
      onBlur={() => draft !== value && onSave(draft)}
      onEnter={() => (document.activeElement as HTMLElement | null)?.blur()}
    />
  )
}

export function Plan() {
  const { data, today, money, edit } = useApp()
  const { categories, goals, settings, transactions } = data
  const expense = categories.filter((c) => c.kind === 'expense' && !c.archived)
  const income = categories.filter((c) => c.kind === 'income' && !c.archived)
  const archived = [...categories.filter((c) => c.archived), ...goals.filter((g) => g.archived)]
  const activeGoals = goals.filter((g) => !g.archived)
  const presets = PRESETS.filter((p) => !goals.some((g) => g.name === p.name))

  const budgets = expense.reduce((a, c) => a + (c.monthlyBudget ?? 0), 0)
  const savings = activeGoals.reduce((a, g) => a + (g.monthlyTarget ?? 0), 0)
  const month = monthOf(today)
  const earned = transactions.filter((t) => t.type === 'income' && inRange(t, month.start, month.end)).reduce((a, t) => a + t.amount, 0)

  const categoryRow = (c: Category) => (
    <li key={c.id} className="plan-row">
      <button className="plan-name" onClick={() => edit({ kind: 'category', category: c })} aria-label={`Editar ${c.name}`}>
        <span className="emoji" aria-hidden="true">{c.emoji}</span>
        <span>{c.name}{c.fixed && <small>Gasto fijo</small>}</span>
      </button>
      {c.kind === 'expense' && (
        <InlineMoney label={`Presupuesto mensual de ${c.name}`} value={c.monthlyBudget} onSave={(v) => void db.categories.update(c.id, { monthlyBudget: v })} />
      )}
    </li>
  )

  return (
    <>
      <header className="page-head"><h1>Plan</h1></header>

      <section className="card">
        <dl className="figures">
          <div><dt>Presupuestos</dt><dd>{money(budgets)}</dd></div>
          <div><dt>Ahorro mensual</dt><dd>{money(savings)}</dd></div>
          <div><dt>Ingresos de este mes</dt><dd>{money(earned)}</dd></div>
        </dl>
        <div className="plan-row">
          <span className="plan-name">
            <span>Límite total de gasto al mes<small>Un tope general, además del de cada categoría</small></span>
          </span>
          <InlineMoney label="Límite total de gasto al mes" value={settings.monthlyLimit} onSave={(v) => void db.settings.update('main', { monthlyLimit: v || null })} />
        </div>
        {settings.monthlyLimit !== null && budgets > settings.monthlyLimit && (
          <p className="form-error">Tus presupuestos suman {money(budgets - settings.monthlyLimit)} más que este límite.</p>
        )}
      </section>

      <div className="columns">
        <section className="card">
          <header className="card-head">
            <h2>Presupuesto por categoría</h2>
            <button className="link" onClick={() => edit({ kind: 'category', type: 'expense' })}>Nueva categoría</button>
          </header>
          <p className="muted">Escribe el tope mensual. Toca el nombre para cambiarlo, archivarlo o marcarlo como gasto fijo.</p>
          <ul className="plan-list">{expense.map(categoryRow)}</ul>
        </section>

        <div className="stack">
          <section className="card">
            <header className="card-head">
              <h2>Metas de ahorro</h2>
              <button className="link" onClick={() => edit({ kind: 'goal' })}>Nueva meta</button>
            </header>
            {activeGoals.map((g) => {
              const total = goalTotal(g, transactions)
              return (
                <button key={g.id} className="goal" onClick={() => edit({ kind: 'goal', goal: g })} aria-label={`Editar ${g.name}`}>
                  <span className="line-head">
                    <span><span aria-hidden="true">{g.emoji}</span> {g.name}</span>
                    <strong>{money(total)}</strong>
                  </span>
                  {g.targetAmount !== null && <Meter value={total} max={g.targetAmount} label={g.name} />}
                  <small>
                    {[
                      g.targetAmount !== null && `Meta: ${money(g.targetAmount)}`,
                      g.monthlyTarget !== null && `${money(g.monthlyTarget)} al mes`,
                      g.deadline && `hasta ${monthName(g.deadline)}`,
                    ].filter(Boolean).join(' · ') || 'Sin aporte mensual definido'}
                  </small>
                </button>
              )
            })}
            {presets.length > 0 && (
              <>
                <p className="muted">{activeGoals.length ? 'Otras ideas:' : 'Empieza con una de estas o crea la tuya:'}</p>
                <div className="chips">
                  {presets.map((p) => (
                    <button key={p.name} className="chip" onClick={() => edit({ kind: 'goal', preset: p })}>
                      <span aria-hidden="true">{p.emoji}</span>{p.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="card">
            <header className="card-head">
              <h2>Categorías de ingreso</h2>
              <button className="link" onClick={() => edit({ kind: 'category', type: 'income' })}>Nueva categoría</button>
            </header>
            <ul className="plan-list">{income.map(categoryRow)}</ul>
          </section>

          {archived.length > 0 && (
            <section className="card">
              <h2>Archivadas</h2>
              <ul className="plan-list">
                {archived.map((x) => (
                  <li key={x.id} className="plan-row">
                    <span className="plan-name"><span className="emoji" aria-hidden="true">{x.emoji}</span>{x.name}</span>
                    <button
                      className="link"
                      onClick={() => void ('kind' in x ? db.categories.update(x.id, { archived: false }) : db.goals.update(x.id, { archived: false }))}
                    >
                      <Icon name="plus" />Restaurar
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  )
}
