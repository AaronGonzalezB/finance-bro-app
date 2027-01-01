import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseBackup, serializeBackup, toCsv } from './backup'
import { daysInMonth, diffMonths, monthOf, shiftPeriod, weekOf } from './dates'
import { db, defaultData, loadData, replaceData } from './db'
import { formatInput, formatMoney, guessCurrency, parseAmount } from './money'
import { buildReport, prorate } from './report'
import { buildSuggestions } from './suggestions'
import type { AppData, Goal, Transaction, TxType } from './types'

let n = 0
const tx = (type: TxType, targetId: string, pesos: number, date: string, note = ''): Transaction => ({
  id: `t${++n}`, type, targetId, amount: pesos * 100, date, note, createdAt: n,
})
const goal = (over: Partial<Goal> = {}): Goal => ({
  id: 'g', name: 'Vacaciones', emoji: '🏖️', targetAmount: null, monthlyTarget: null, deadline: null, initialAmount: 0, archived: false, ...over,
})
function make(budgets: Record<string, number>, transactions: Transaction[], over: Partial<AppData> = {}): AppData {
  const data = defaultData()
  data.settings.currency = 'COP'
  for (const c of data.categories) if (c.id in budgets) c.monthlyBudget = budgets[c.id]! * 100
  return { ...data, transactions, ...over }
}
const month = (data: AppData, today: string, of = today) => {
  const report = buildReport(data, monthOf(of), today)
  return { report, ids: buildSuggestions(data, report).map((s) => s.id), suggestions: buildSuggestions(data, report) }
}

describe('dinero', () => {
  it.each([
    ['25000', 'COP', 2500000], ['25.000', 'COP', 2500000], ['$ 1.250.000', 'COP', 125000000],
    ['25.00', 'COP', 250000], ['25.000,00', 'COP', 2500000],
    ['12.50', 'USD', 1250], ['12,5', 'USD', 1250], ['1,234.56', 'USD', 123456],
    ['1.234,56', 'EUR', 123456], ['1.234', 'EUR', 123400], ['1.234.567', 'EUR', 123456700], ['0,05', 'EUR', 5], ['12.', 'USD', 1200],
  ])('interpreta %s en %s', (text, code, cents) => expect(parseAmount(text, code)).toBe(cents))
  it('devuelve null sin dígitos', () => {
    expect(parseAmount('', 'COP')).toBeNull()
    expect(parseAmount('abc.', 'USD')).toBeNull()
  })
  it('lo que muestra un campo se vuelve a leer igual', () => {
    for (const code of ['COP', 'USD', 'EUR', 'MXN', 'PEN', 'CLP', 'ARS'])
      for (const cents of [100, 99900, 100000, 123456700]) expect(parseAmount(formatInput(cents, code), code)).toBe(cents)
    for (const code of ['USD', 'EUR', 'MXN', 'PEN'])
      for (const cents of [5, 1250, 123456]) expect(parseAmount(formatInput(cents, code), code)).toBe(cents)
  })
  it('formatea sin decimales en pesos colombianos', () => expect(formatMoney(2500000, 'COP')).toBe('$\u00a025.000'))
  it('deduce la moneda por zona horaria', () => {
    expect(guessCurrency('America/Bogota')).toBe('COP')
    expect(guessCurrency('Asia/Tokyo')).toBe('USD')
  })
})

describe('fechas', () => {
  it('la semana va de lunes a domingo y cruza de año', () => {
    expect(weekOf('2027-01-01')).toMatchObject({ start: '2026-12-28', end: '2027-01-03' })
    expect(weekOf('2027-01-03').start).toBe('2026-12-28')
    expect(weekOf('2027-01-04').start).toBe('2027-01-04')
  })
  it('navega entre meses', () => {
    expect(shiftPeriod(monthOf('2027-03-31'), -1)).toMatchObject({ start: '2027-02-01', end: '2027-02-28' })
    expect(shiftPeriod(monthOf('2026-12-15'), 1).start).toBe('2027-01-01')
    expect(daysInMonth('2028-02-10')).toBe(29)
    expect(diffMonths('2026-11-01', '2027-02')).toBe(3)
  })
})

describe('evaluación', () => {
  it('calcula totales y disponible', () => {
    const { report } = month(make({}, [
      tx('income', 'salario', 1000, '2027-01-01'), tx('expense', 'mercado', 300, '2027-01-02'),
      tx('saving', 'g', 200, '2027-01-02'), tx('saving', 'g', -50, '2027-01-03'), tx('expense', 'mercado', 999, '2026-12-31'),
    ], { goals: [goal()] }), '2027-01-10')
    expect(report).toMatchObject({ income: 100000, expenses: 30000, saved: 15000, available: 55000 })
  })
  it('marca estados por gasto y por proyección', () => {
    const { report } = month(make({ mercado: 100, ropa: 100, cafe: 100, transporte: 310 }, [
      tx('expense', 'mercado', 101, '2027-01-05'), tx('expense', 'ropa', 80, '2027-01-05'), tx('expense', 'cafe', 100, '2027-01-05'), tx('expense', 'transporte', 120, '2027-01-05'),
    ]), '2027-01-10')
    const status = Object.fromEntries(report.lines.map((l) => [l.category.id, l.status]))
    expect(status).toEqual({ mercado: 'over', ropa: 'watch', cafe: 'watch', transporte: 'watch' })
    expect(report).toMatchObject({ budgetsMet: 3, budgetsTotal: 4 })
  })
  it('no proyecta en los primeros días ni en gastos fijos', () => {
    expect(month(make({ mercado: 1000 }, [tx('expense', 'mercado', 200, '2027-01-02')]), '2027-01-03').report.lines[0]!.status).toBe('ok')
    expect(month(make({ vivienda: 1000 }, [tx('expense', 'vivienda', 700, '2027-01-02')]), '2027-01-10').report.lines[0]!.projected).toBeNull()
  })
  it('un gasto fijo no descuadra la semana', () => {
    const data = make({ vivienda: 1000, mercado: 310 }, [tx('expense', 'vivienda', 1000, '2027-01-05'), tx('expense', 'mercado', 60, '2027-01-05')])
    data.settings.monthlyLimit = 200000
    const r = buildReport(data, weekOf('2027-01-06'), '2027-01-06')
    expect(r.budgetsTotal).toBe(1)
    expect(r.limit!.spent).toBe(6000)
    expect(r.lines.find((l) => l.category.id === 'mercado')!.budget).toBe(7000)
  })
  it('prorratea una semana entre dos meses', () =>
    expect(prorate(3100, weekOf('2027-02-01'))).toBe(Math.round((3100 / 28) * 7)))
  it('compara con el mes anterior hasta el mismo día', () => {
    const { report } = month(make({}, [tx('expense', 'mercado', 10, '2026-12-05'), tx('expense', 'mercado', 90, '2026-12-25')]), '2027-01-10')
    expect(report.previousExpenses).toBe(1000)
  })
})

describe('recomendaciones', () => {
  it('avisa del exceso y propone de dónde compensar', () => {
    const { suggestions } = month(make({ restaurantes: 100, ropa: 200 }, [tx('expense', 'restaurantes', 150, '2027-01-05')]), '2027-01-10')
    expect(suggestions[0]).toMatchObject({ id: 'over-restaurantes', severity: 'critical' })
    expect(suggestions[0]!.title).toContain('$\u00a050')
    expect(suggestions[0]!.body).toContain('Ropa')
  })
  it('detecta gasto fuera del plan', () => {
    expect(month(make({ mercado: 900 }, [tx('expense', 'ropa', 50, '2027-01-05')]), '2027-01-06').ids).toContain('unplanned')
  })
  it('propone separar lo que se repite en Otros', () => {
    const { suggestions } = month(make({}, [
      tx('expense', 'otros', 50, '2027-01-02', 'Peluquería'), tx('expense', 'otros', 50, '2027-01-03', 'peluqueria '), tx('expense', 'otros', 50, '2027-01-04', 'Llaves'),
    ]), '2027-01-05')
    const action = suggestions.find((s) => s.id === 'fallback')!.action
    expect(action).toMatchObject({ kind: 'split', name: 'Peluquería' })
    expect(action?.kind === 'split' && action.txIds).toHaveLength(2)
  })
  it('sugiere ahorrar cuando hay disponible', () => {
    const data = make({}, [tx('income', 'salario', 1000, '2027-01-01')], { goals: [goal({ monthlyTarget: 20000 })] })
    expect(month(data, '2027-01-02').ids).toContain('savings-ready')
    expect(month(make({}, [], { goals: data.goals }), '2027-01-25').ids).toContain('savings-behind')
    expect(month(data, '2027-02-02', '2027-01-15').ids).toContain('savings-missed')
  })
  it('calcula el aporte necesario para llegar a tiempo', () => {
    const g = goal({ targetAmount: 120000, deadline: '2027-03', monthlyTarget: 30000 })
    const s = month(make({}, [], { goals: [g] }), '2027-01-02').suggestions.find((s) => s.id === 'goal-pace-g')!
    expect(s.body).toContain('$\u00a0400')
    expect(month(make({}, [], { goals: [{ ...g, monthlyTarget: 40000 }] }), '2027-01-02').ids).not.toContain('goal-pace-g')
    expect(month(make({}, [], { goals: [{ ...g, deadline: '2026-12' }] }), '2027-01-02').ids).toContain('goal-late-g')
  })
  it('detecta déficit, límite superado y plan mayor que el ingreso', () => {
    const data = make({ mercado: 2000 }, [tx('income', 'salario', 1000, '2027-01-01'), tx('expense', 'mercado', 1200, '2027-01-02')])
    data.settings.monthlyLimit = 110000
    expect(month(data, '2027-01-03').ids).toEqual(expect.arrayContaining(['deficit', 'limit-over', 'plan-too-big']))
  })
  it('felicita solo si todo va bien y calla sin datos', () => {
    expect(month(make({ mercado: 900 }, [tx('expense', 'mercado', 50, '2027-01-05')]), '2027-01-06').ids).toEqual(['good'])
    expect(month(make({}, []), '2027-01-06').ids).toEqual([])
    expect(month(make({ mercado: 900 }, []), '2027-01-06', '2027-03-01').ids).toEqual([])
  })
})

describe('copias y base de datos', () => {
  beforeEach(() => db.delete().then(() => db.open()))
  it('crea las categorías base al abrir por primera vez', async () => {
    const data = await loadData()
    expect(data.categories.length).toBeGreaterThan(20)
    expect(data.settings.id).toBe('main')
  })
  it('restaura una copia completa', async () => {
    const data = make({ mercado: 500 }, [tx('expense', 'mercado', 20, '2027-01-05', 'pan')], { goals: [goal({ deadline: '2027-06' })] })
    await replaceData(parseBackup(serializeBackup(data)))
    const loaded = await loadData()
    expect(loaded.transactions).toEqual(data.transactions)
    expect(loaded.goals).toEqual(data.goals)
    expect(loaded.categories.find((c) => c.id === 'mercado')!.monthlyBudget).toBe(50000)
  })
  it('rechaza archivos ajenos o dañados', () => {
    expect(() => parseBackup('hola')).toThrow()
    expect(() => parseBackup('{"app":"otra"}')).toThrow()
    const bad = JSON.parse(serializeBackup(make({}, [tx('expense', 'mercado', 1, '2027-01-01')])))
    bad.data.transactions[0].amount = '100'
    expect(() => parseBackup(JSON.stringify(bad))).toThrow('dañada')
  })
  it('exporta CSV escapando notas', () => {
    const csv = toCsv(make({}, [tx('expense', 'mercado', 25, '2027-01-05', 'pan; "leche"'), tx('expense', 'mercado', 1, '2027-01-06', '=1+1')]))
    expect(csv).toContain('2027-01-05;Gasto;Mercado;25,00;"pan; ""leche"""')
    expect(csv).toContain(";'=1+1")
  })
})
