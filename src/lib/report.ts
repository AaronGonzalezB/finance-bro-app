import { addDays, daysInMonth, diffDays, monthOf, type Period } from './dates'
import type { AppData, Category, Cents, DateKey, Goal, Transaction } from './types'

/** Desde este porcentaje del presupuesto se avisa. */
export const WATCH_RATIO = 0.8
/** Con menos días el ritmo de gasto todavía no dice nada útil. */
const MIN_DAYS_TO_PROJECT = 7

export type Status = 'ok' | 'watch' | 'over' | 'none'

export interface CategoryLine {
  category: Category
  spent: Cents
  budget: Cents | null
  projected: Cents | null
  status: Status
}

export interface GoalLine {
  goal: Goal
  /** Aporte neto del mes evaluado. */
  contributed: Cents
  /** Total acumulado al cierre del periodo. */
  total: Cents
}

export interface Report {
  period: Period
  isCurrent: boolean
  isPast: boolean
  elapsed: number
  daysLeft: number
  income: Cents
  expenses: Cents
  saved: Cents
  available: Cents
  /** Gastos del mes anterior hasta el mismo día (solo en vista mensual). */
  previousExpenses: Cents | null
  previousIncome: Cents | null
  lines: CategoryLine[]
  limit: { spent: Cents; budget: Cents; projected: Cents | null; status: Status } | null
  goals: GoalLine[]
  budgetsMet: number
  budgetsTotal: number
}

export const inRange = (t: Transaction, start: DateKey, end: DateKey) => t.date >= start && t.date <= end
const sum = (txs: Transaction[]) => txs.reduce((a, t) => a + t.amount, 0)

/** Parte de un importe mensual que corresponde a los días del periodo. */
export function prorate(monthly: Cents, period: Period): Cents {
  if (period.kind === 'month') return monthly
  let total = 0
  for (let d = period.start; d <= period.end; d = addDays(d, 1)) total += monthly / daysInMonth(d)
  return Math.round(total)
}

export function statusOf(spent: Cents, budget: Cents | null, projected: Cents | null): Status {
  if (budget === null) return 'none'
  if (spent > budget) return 'over'
  if (spent > 0 && spent >= budget * WATCH_RATIO) return 'watch'
  if (projected !== null && projected > budget) return 'watch'
  return 'ok'
}

export function goalTotal(goal: Goal, txs: Transaction[], until: DateKey = '9999-12-31'): Cents {
  return goal.initialAmount + sum(txs.filter((t) => t.type === 'saving' && t.targetId === goal.id && t.date <= until))
}

export function buildReport(data: AppData, period: Period, today: DateKey): Report {
  const { categories, goals, transactions, settings } = data
  const txs = transactions.filter((t) => inRange(t, period.start, period.end))
  const ofType = (type: Transaction['type'], list = txs) => list.filter((t) => t.type === type)

  const days = diffDays(period.start, period.end) + 1
  const elapsed = Math.min(days, Math.max(0, diffDays(period.start, today) + 1))
  const isCurrent = today >= period.start && today <= period.end
  const monthly = period.kind === 'month'
  const canProject = monthly && isCurrent && elapsed >= MIN_DAYS_TO_PROJECT
  const project = (spent: Cents) => Math.round((spent / elapsed) * days)

  const spentBy = new Map<string, Cents>()
  for (const t of ofType('expense')) spentBy.set(t.targetId, (spentBy.get(t.targetId) ?? 0) + t.amount)

  const lines: CategoryLine[] = categories
    .filter((c) => c.kind === 'expense')
    .map((category) => {
      const spent = spentBy.get(category.id) ?? 0
      // Un arriendo pagado el lunes no significa que la semana vaya mal.
      const evaluated = category.monthlyBudget !== null && !category.archived && (monthly || !category.fixed)
      const budget = evaluated ? prorate(category.monthlyBudget!, period) : null
      const projected = canProject && !category.fixed && spent > 0 ? project(spent) : null
      return { category, spent, budget, projected, status: statusOf(spent, budget, projected) }
    })
    .filter((l) => l.spent > 0 || l.budget !== null)
    .sort((a, b) => b.spent - a.spent || a.category.order - b.category.order)

  const income = sum(ofType('income'))
  const expenses = sum(ofType('expense'))
  const saved = sum(ofType('saving'))

  const isFixed = (l: CategoryLine) => l.category.fixed
  const fixedSpent = lines.filter(isFixed).reduce((a, l) => a + l.spent, 0)

  let limit: Report['limit'] = null
  if (settings.monthlyLimit !== null) {
    if (monthly) {
      const fixedExpected = lines.filter(isFixed).reduce((a, l) => a + Math.max(l.spent, l.budget ?? 0), 0)
      const projected = canProject && expenses > 0 ? fixedExpected + project(expenses - fixedSpent) : null
      const budget = settings.monthlyLimit
      limit = { spent: expenses, budget, projected, status: statusOf(expenses, budget, projected) }
    } else {
      // Por semana solo cuenta lo variable: se descuentan antes los gastos fijos.
      const fixedBudget = categories
        .filter((c) => c.kind === 'expense' && c.fixed && !c.archived)
        .reduce((a, c) => a + (c.monthlyBudget ?? 0), 0)
      const budget = prorate(Math.max(0, settings.monthlyLimit - fixedBudget), period)
      const spent = expenses - fixedSpent
      if (budget > 0) limit = { spent, budget, projected: null, status: statusOf(spent, budget, null) }
    }
  }

  // El ahorro siempre se mide por mes, también al mirar una semana.
  const reference = isCurrent ? today : period.end
  const goalMonth = monthly ? period : monthOf(reference)
  const goalLines = goals
    .filter((g) => !g.archived)
    .map((goal) => ({
      goal,
      contributed: sum(transactions.filter((t) => t.type === 'saving' && t.targetId === goal.id && inRange(t, goalMonth.start, goalMonth.end))),
      total: goalTotal(goal, transactions, goalMonth.end),
    }))

  let previousExpenses: Cents | null = null
  let previousIncome: Cents | null = null
  if (monthly) {
    const prev = monthOf(addDays(period.start, -1))
    const sameDay = isCurrent ? addDays(prev.start, elapsed - 1) : prev.end
    const until = sameDay < prev.end ? sameDay : prev.end
    const before = transactions.filter((t) => inRange(t, prev.start, prev.end))
    if (before.length > 0) {
      previousExpenses = sum(ofType('expense', before).filter((t) => t.date <= until))
      previousIncome = sum(ofType('income', before))
    }
  }

  const budgeted = lines.filter((l) => l.budget !== null)
  return {
    period,
    isCurrent,
    isPast: today > period.end,
    elapsed,
    daysLeft: days - elapsed,
    income,
    expenses,
    saved,
    available: income - expenses - saved,
    previousExpenses,
    previousIncome,
    lines,
    limit,
    goals: goalLines,
    budgetsMet: budgeted.filter((l) => l.status !== 'over').length,
    budgetsTotal: budgeted.length,
  }
}
