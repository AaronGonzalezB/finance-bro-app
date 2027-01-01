import { useMemo, useRef, useState } from 'react'
import { useApp } from '../app-context'
import { addDays } from '../lib/dates'
import { db, newId } from '../lib/db'
import { currencyInfo } from '../lib/money'
import type { Category, Cents, Goal, TxType } from '../lib/types'
import { Icon } from './Icon'
import { MoneyInput } from './MoneyInput'
import { Segmented } from './ui'

const VISIBLE = 8
const USAGE_DAYS = 60
const DONE: Record<TxType, string> = { expense: 'Gasto', income: 'Ingreso', saving: 'Ahorro' }

/** Registro en dos pasos: escribir el valor y tocar la categoría, que guarda. */
export function QuickEntry() {
  const { data, today, money, toast, edit } = useApp()
  const [type, setType] = useState<TxType>('expense')
  const [amount, setAmount] = useState<Cents | null>(null)
  const [note, setNote] = useState('')
  const [date, setDate] = useState<string | null>(null)
  const [withdraw, setWithdraw] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [missing, setMissing] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const saving = useRef(false)
  const hasKeyboard = useMemo(() => window.matchMedia('(pointer: fine)').matches, [])

  const { categories, goals, transactions } = data
  // Las más usadas van primero. El orden solo se recalcula al abrir la pantalla
  // o cambiar de tipo, para que los botones no se muevan entre un registro y otro.
  const [usage] = useState(() => {
    const since = addDays(today, -USAGE_DAYS)
    const count = new Map<string, number>()
    for (const t of transactions) if (t.date >= since) count.set(t.targetId, (count.get(t.targetId) ?? 0) + 1)
    return count
  })
  const targets: (Category | Goal)[] =
    type === 'saving'
      ? goals.filter((g) => !g.archived)
      : categories
          .filter((c) => c.kind === type && !c.archived)
          .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || a.order - b.order)
  const visible = showAll || targets.length <= VISIBLE + 1 ? targets : targets.slice(0, VISIBLE)

  function needAmount() {
    setMissing(true)
    amountRef.current?.focus()
  }

  async function save(target: Category | Goal) {
    if (!amount) return needAmount()
    if (saving.current) return
    saving.current = true
    const id = newId()
    try {
      await db.transactions.add({
        id,
        type,
        amount: type === 'saving' && withdraw ? -amount : amount,
        date: date || today,
        targetId: target.id,
        note: note.trim(),
        createdAt: Date.now(),
      })
      const what = type === 'saving' && withdraw ? 'Retiro' : DONE[type]
      toast({
        text: `${what} registrado: ${money(amount)} · ${target.name}`,
        actionLabel: 'Deshacer',
        onAction: () => void db.transactions.delete(id),
      })
      setAmount(null)
      setNote('')
      setDate(null)
      setWithdraw(false)
      if (hasKeyboard) amountRef.current?.focus()
    } catch {
      toast({ text: 'No se pudo guardar. Inténtalo de nuevo.' })
    } finally {
      saving.current = false
    }
  }

  function createTarget() {
    if (type === 'saving') return edit({ kind: 'goal' })
    edit({ kind: 'category', type, onSaved: (c) => void (amount ? save(c) : undefined) })
  }

  const symbol = currencyInfo(data.settings.currency).code
  return (
    <section className="capture" aria-label="Registro rápido">
      <Segmented<TxType>
        label="Tipo de movimiento"
        options={[['expense', 'Gasto'], ['income', 'Ingreso'], ['saving', 'Ahorro']]}
        value={type}
        onChange={(t) => {
          setType(t)
          setShowAll(false)
          setWithdraw(false)
        }}
      />
      <label className={`capture-amount${missing ? ' is-missing' : ''}`}>
        <span>{missing ? 'Primero escribe el valor' : 'Valor'}</span>
        <span className="capture-field">
          <span aria-hidden="true">{symbol}</span>
          <MoneyInput
            value={amount}
            onChange={(v) => {
              setAmount(v)
              setMissing(false)
            }}
            inputRef={amountRef}
            autoFocus={hasKeyboard}
            placeholder="0"
            onEnter={() => (amount ? gridRef.current?.querySelector('button')?.focus() : needAmount())}
          />
        </span>
      </label>
      <div className="capture-extra">
        <input aria-label="Nota (opcional)" placeholder="Nota (opcional)" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
        <input aria-label="Fecha" type="date" max={today} value={date ?? today} onChange={(e) => setDate(e.target.value || null)} />
      </div>
      {type === 'saving' && goals.some((g) => !g.archived) && (
        <label className="check">
          <input type="checkbox" checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)} />
          Es un retiro: saco dinero de la meta
        </label>
      )}
      <p className="capture-hint">
        {type === 'saving'
          ? targets.length ? 'Toca la meta y queda guardado' : 'Crea tu primera meta para empezar a ahorrar'
          : 'Toca la categoría y queda guardado'}
      </p>
      <div className="chips" ref={gridRef}>
        {visible.map((t) => (
          <button key={t.id} type="button" className="chip" onClick={() => void save(t)}>
            <span aria-hidden="true">{t.emoji}</span>
            {t.name}
          </button>
        ))}
        {visible.length < targets.length && (
          <button type="button" className="chip chip-quiet" onClick={() => setShowAll(true)}>
            Ver {targets.length - visible.length} más
          </button>
        )}
        <button type="button" className="chip chip-quiet" onClick={createTarget}>
          <Icon name="plus" />
          {type === 'saving' ? 'Nueva meta' : 'Nueva'}
        </button>
      </div>
    </section>
  )
}
