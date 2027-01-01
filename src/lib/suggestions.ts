import { diffMonths, monthName } from './dates'
import { formatMoney } from './money'
import { inRange, type CategoryLine, type Report } from './report'
import type { AppData, Cents } from './types'

export type Severity = 'critical' | 'warning' | 'info' | 'good'

export type SuggestionAction =
  | { kind: 'navigate'; label: string; to: string }
  | { kind: 'split'; label: string; name: string; txIds: string[] }

export interface Suggestion {
  id: string
  severity: Severity
  title: string
  body: string
  action?: SuggestionAction
}

/** Por encima de esta parte del gasto, "Otros" esconde información. */
const FALLBACK_SHARE = 0.1
/** A partir de este día del mes, el ahorro pendiente pasa a ser un aviso. */
const SAVINGS_WARNING_DAY = 20

const ORDER: Severity[] = ['critical', 'warning', 'info', 'good']
const plan = (label: string): SuggestionAction => ({ kind: 'navigate', label, to: 'plan' })
const normalize = (s: string) =>
  s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const listNames = (names: string[]) => new Intl.ListFormat('es').format(names)

export function buildSuggestions(data: AppData, report: Report): Suggestion[] {
  const out = report.period.kind === 'month' ? monthRules(data, report) : weekRules(data, report)
  return out.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity))
}

function weekRules(data: AppData, r: Report): Suggestion[] {
  const money = (c: Cents) => formatMoney(c, data.settings.currency)
  const when = r.isCurrent ? 'Esta semana llevas' : 'Esa semana gastaste'
  const out: Suggestion[] = []
  if (r.limit?.status === 'over') {
    out.push({
      id: 'week-limit',
      severity: 'warning',
      title: 'Superaste el ritmo semanal',
      body: `${when} ${money(r.limit.spent)} en gastos variables y tu límite equivale a ${money(r.limit.budget)} por semana.`,
    })
  }
  for (const l of r.lines.filter((l) => l.status === 'over')) {
    out.push({
      id: `week-over-${l.category.id}`,
      severity: 'warning',
      title: `${l.category.name}: por encima del ritmo semanal`,
      body: `${when} ${money(l.spent)}; tu presupuesto equivale a ${money(l.budget!)} por semana.${r.isCurrent ? ' Si fue una compra para varias semanas, no hay problema: compénsalo en las próximas.' : ''}`,
    })
  }
  if (out.length === 0 && r.budgetsTotal > 0 && r.expenses > 0) {
    out.push({
      id: 'week-good',
      severity: 'good',
      title: r.isCurrent ? 'Buena semana hasta ahora' : 'Semana dentro del plan',
      body: 'Ninguna categoría supera su ritmo semanal.',
    })
  }
  return out
}

function monthRules(data: AppData, r: Report): Suggestion[] {
  const money = (c: Cents) => formatMoney(c, data.settings.currency)
  const out: Suggestion[] = []
  const active = r.isCurrent
  if (!active && !r.isPast) return out

  if (r.income > 0 && r.expenses > r.income) {
    out.push({
      id: 'deficit',
      severity: 'critical',
      title: active ? 'Estás gastando más de lo que ingresa' : 'Gastaste más de lo que ingresó',
      body: `La diferencia es de ${money(r.expenses - r.income)}. ${active ? 'Aplaza los gastos que puedan esperar hasta tu próximo ingreso.' : 'Mira qué categorías pesaron más antes de planear el siguiente mes.'}`,
    })
  }

  if (r.limit?.status === 'over') {
    out.push({
      id: 'limit-over',
      severity: 'critical',
      title: 'Superaste tu límite de gasto mensual',
      body: `${active ? 'Llevas' : 'Gastaste'} ${money(r.limit.spent)} de ${money(r.limit.budget)}: ${money(r.limit.spent - r.limit.budget)} de más.`,
    })
  } else if (active && r.limit?.projected && r.limit.projected > r.limit.budget) {
    out.push({
      id: 'limit-pace',
      severity: 'warning',
      title: 'Vas camino a superar tu límite mensual',
      body: `A este ritmo cerrarías el mes en ${money(r.limit.projected)}, con un límite de ${money(r.limit.budget)}.`,
    })
  }

  // Categoría con más margen para compensar un exceso en otra.
  const room = (l: CategoryLine) => l.budget! - Math.max(l.spent, l.projected ?? 0)
  const donor = r.lines
    .filter((l) => l.status === 'ok' && !l.category.fixed && room(l) > 0)
    .sort((a, b) => room(b) - room(a))[0]

  for (const l of r.lines) {
    if (l.status === 'over') {
      const excess = l.spent - l.budget!
      const advice = !active
        ? 'Si se repite cada mes, sube el presupuesto y baja otro.'
        : donor
          ? `Puedes compensarlo con ${donor.category.name}, donde tienes ${money(room(donor))} de margen.`
          : 'Si fue algo puntual, frena aquí; si se repite cada mes, ajusta el presupuesto.'
      out.push({
        id: `over-${l.category.id}`,
        severity: 'critical',
        title: `${l.category.name}: te pasaste por ${money(excess)}`,
        body: `${active ? 'Llevas' : 'Gastaste'} ${money(l.spent)} de ${money(l.budget!)}. ${advice}`,
        action: plan('Ajustar presupuesto'),
      })
    } else if (active && l.status === 'watch' && !l.category.fixed && r.daysLeft > 0) {
      const left = l.budget! - l.spent
      const perDay = Math.floor(left / r.daysLeft / 100) * 100
      const pace = l.projected !== null && l.projected > l.budget! ? `A este ritmo terminarías en ${money(l.projected)}. ` : ''
      out.push({
        id: `watch-${l.category.id}`,
        severity: 'warning',
        title: `${l.category.name}: te quedan ${money(left)}`,
        body: `${pace}Para cumplir, gasta como máximo ${money(perDay)} al día durante los ${r.daysLeft} días que faltan.`,
      })
    }
  }

  const unplanned = r.lines.filter((l) => l.spent > 0 && l.category.monthlyBudget === null && !l.category.fallback)
  if (unplanned.length > 0) {
    const total = unplanned.reduce((a, l) => a + l.spent, 0)
    const names = unplanned.slice(0, 3).map((l) => l.category.name)
    if (unplanned.length > 3) names.push(`${unplanned.length - 3} más`)
    const first = r.budgetsTotal === 0
    out.push({
      id: 'unplanned',
      severity: first ? 'info' : 'warning',
      title: first ? 'Ponles presupuesto a tus gastos principales' : `${money(total)} por fuera de tu plan`,
      body: first
        ? `Empieza por ${names[0]}, donde más gastas. Con un tope definido puedo avisarte antes de que te pases.`
        : `${listNames(names)}: hay gastos, pero no presupuesto. Asígnales uno para no perderlos de vista.`,
      action: plan('Asignar presupuesto'),
    })
  }

  const fallbackIds = new Set(data.categories.filter((c) => c.fallback && c.kind === 'expense').map((c) => c.id))
  const loose = data.transactions.filter(
    (t) => t.type === 'expense' && fallbackIds.has(t.targetId) && inRange(t, r.period.start, r.period.end),
  )
  const looseTotal = loose.reduce((a, t) => a + t.amount, 0)
  if (r.expenses > 0 && looseTotal / r.expenses > FALLBACK_SHARE) {
    const groups = Object.values(Object.groupBy(loose.filter((t) => t.note.trim()), (t) => normalize(t.note)))
    const top = groups.sort((a, b) => b!.length - a!.length)[0]
    const repeated = top && top.length >= 2 ? top : null
    const name = repeated?.[0]!.note.trim()
    out.push({
      id: 'fallback',
      severity: 'info',
      title: `«Otros» ya es el ${Math.round((looseTotal / r.expenses) * 100)} % de tu gasto`,
      body: repeated
        ? `«${name}» aparece ${repeated.length} veces. Con su propia categoría sabrías cuánto te cuesta.`
        : 'Añade una nota a esos gastos o crea categorías nuevas para saber en qué se van.',
      action: repeated
        ? { kind: 'split', label: 'Crear categoría', name: name!, txIds: repeated.map((t) => t.id) }
        : { kind: 'navigate', label: 'Ver movimientos', to: 'movimientos' },
    })
  }

  const missing = r.goals.reduce((a, g) => a + Math.max(0, (g.goal.monthlyTarget ?? 0) - g.contributed), 0)
  if (missing > 0) {
    if (!active) {
      out.push({
        id: 'savings-missed',
        severity: 'warning',
        title: `Faltaron ${money(missing)} para tu ahorro del mes`,
        body: 'Prueba a apartar el ahorro apenas recibas tu ingreso, antes de empezar a gastar.',
      })
    } else if (r.income > 0 && r.available >= missing) {
      out.push({
        id: 'savings-ready',
        severity: 'info',
        title: `Ya puedes apartar ${money(missing)}`,
        body: `Con eso completas tus metas de ahorro del mes y te quedarían ${money(r.available - missing)} disponibles.`,
        action: { kind: 'navigate', label: 'Registrar ahorro', to: 'inicio' },
      })
    } else if (r.elapsed >= SAVINGS_WARNING_DAY) {
      out.push({
        id: 'savings-behind',
        severity: 'warning',
        title: `Te faltan ${money(missing)} para tu ahorro del mes`,
        body: `Te quedan ${money(Math.max(0, r.available))} disponibles según lo registrado. Aparta primero lo de la meta más importante.`,
      })
    }
  }

  if (active) {
    for (const { goal, total, contributed } of r.goals) {
      if (!goal.targetAmount || !goal.deadline || total >= goal.targetAmount) continue
      const monthsLeft = diffMonths(r.period.start, goal.deadline) + 1
      if (monthsLeft < 1) {
        out.push({
          id: `goal-late-${goal.id}`,
          severity: 'warning',
          title: `${goal.name}: la fecha ya pasó`,
          body: `Faltan ${money(goal.targetAmount - total)}. Ponle una fecha nueva para recalcular el aporte mensual.`,
          action: plan('Ajustar meta'),
        })
        continue
      }
      const required = Math.ceil((goal.targetAmount - total + contributed) / monthsLeft / 100) * 100
      if (required > (goal.monthlyTarget ?? 0)) {
        out.push({
          id: `goal-pace-${goal.id}`,
          severity: 'warning',
          title: `${goal.name}: el aporte no alcanza`,
          body: `Para llegar a ${money(goal.targetAmount)} en ${monthName(goal.deadline)} necesitas ${money(required)} al mes${goal.monthlyTarget ? `; hoy tienes planeados ${money(goal.monthlyTarget)}` : ''}.`,
          action: plan('Ajustar meta'),
        })
      }
    }

    const expected = Math.max(r.income, r.previousIncome ?? 0)
    const planned =
      data.categories.reduce((a, c) => a + (c.archived || c.kind !== 'expense' ? 0 : (c.monthlyBudget ?? 0)), 0) +
      data.goals.reduce((a, g) => a + (g.archived ? 0 : (g.monthlyTarget ?? 0)), 0)
    if (expected > 0 && planned > expected) {
      out.push({
        id: 'plan-too-big',
        severity: 'warning',
        title: 'Tu plan suma más de lo que ingresa',
        body: `Presupuestos y ahorro suman ${money(planned)} y tu ingreso registrado es de ${money(expected)}. Recorta ${money(planned - expected)}.`,
        action: plan('Revisar plan'),
      })
    }
  }

  if (r.budgetsTotal > 0 && r.expenses > 0 && !out.some((s) => s.severity === 'critical' || s.severity === 'warning')) {
    out.push({
      id: 'good',
      severity: 'good',
      title: active ? 'Vas dentro del plan' : 'Cerraste el mes dentro del plan',
      body: `${r.budgetsMet} de ${r.budgetsTotal} presupuestos en orden.`,
    })
  }
  return out
}
