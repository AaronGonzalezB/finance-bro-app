import { useState } from 'react'
import { useApp } from '../app-context'
import { db, newId } from '../lib/db'
import type { Category, Cents, Goal, Transaction, TxType } from '../lib/types'
import { MoneyInput } from './MoneyInput'
import { Dialog, Segmented } from './ui'

function Actions({ onDelete, deleteLabel, disabled }: { onDelete?: () => void; deleteLabel?: string; disabled?: boolean }) {
  return (
    <div className="actions">
      {onDelete && <button type="button" className="danger" onClick={onDelete}>{deleteLabel}</button>}
      <button type="submit" className="primary" disabled={disabled}>Guardar</button>
    </div>
  )
}

const submit = (fn: () => Promise<void>) => (e: React.FormEvent) => {
  e.preventDefault()
  void fn()
}

export function TransactionDialog({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { data, today, toast } = useApp()
  const [type, setType] = useState<TxType>(tx.type)
  const [amount, setAmount] = useState<Cents | null>(Math.abs(tx.amount))
  const [withdraw, setWithdraw] = useState(tx.amount < 0)
  const [targetId, setTargetId] = useState(tx.targetId)
  const [date, setDate] = useState(tx.date)
  const [note, setNote] = useState(tx.note)

  const usable = (x: Category | Goal) => !x.archived || x.id === tx.targetId
  const optionsFor = (t: TxType) =>
    t === 'saving' ? data.goals.filter(usable) : data.categories.filter((c) => c.kind === t && usable(c))
  const options = optionsFor(type)

  const save = submit(async () => {
    if (!amount || !targetId || !date) return
    const signed = type === 'saving' && withdraw ? -amount : amount
    await db.transactions.update(tx.id, { type, amount: signed, targetId, date, note: note.trim() })
    toast({ text: 'Cambios guardados' })
    onClose()
  })

  async function remove() {
    await db.transactions.delete(tx.id)
    toast({ text: 'Movimiento eliminado', actionLabel: 'Deshacer', onAction: () => void db.transactions.put(tx) })
    onClose()
  }

  return (
    <Dialog title="Editar movimiento" onClose={onClose}>
      <form onSubmit={save}>
        <Segmented<TxType>
          label="Tipo de movimiento"
          options={[['expense', 'Gasto'], ['income', 'Ingreso'], ['saving', 'Ahorro']]}
          value={type}
          onChange={(t) => {
            setType(t)
            setTargetId(t === tx.type ? tx.targetId : (optionsFor(t)[0]?.id ?? ''))
          }}
        />
        <label>Valor<MoneyInput value={amount} onChange={setAmount} /></label>
        <label>
          {type === 'saving' ? 'Meta' : 'Categoría'}
          <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            {options.length === 0 && <option value="">Todavía no tienes metas</option>}
            {options.map((o) => <option key={o.id} value={o.id}>{o.emoji} {o.name}</option>)}
          </select>
        </label>
        {type === 'saving' && (
          <label className="check">
            <input type="checkbox" checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)} />
            Es un retiro
          </label>
        )}
        <label>Fecha<input type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Nota<input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <Actions onDelete={() => void remove()} deleteLabel="Eliminar" disabled={!amount || !targetId} />
      </form>
    </Dialog>
  )
}

export function CategoryDialog({ category, type = 'expense', name: initialName = '', onSaved, onClose }: {
  category?: Category
  type?: Category['kind']
  name?: string
  onSaved?: (c: Category) => void
  onClose: () => void
}) {
  const { data, toast } = useApp()
  const kind = category?.kind ?? type
  const [name, setName] = useState(category?.name ?? initialName)
  const [emoji, setEmoji] = useState(category?.emoji ?? '')
  const [budget, setBudget] = useState<Cents | null>(category?.monthlyBudget ?? null)
  const [fixed, setFixed] = useState(category?.fixed ?? false)

  const used = category ? data.transactions.some((t) => t.targetId === category.id) : false
  const clean = name.trim()
  const duplicate = data.categories.find(
    (c) => c.id !== category?.id && c.kind === kind && c.name.toLowerCase() === clean.toLowerCase(),
  )

  const save = submit(async () => {
    if (!clean || duplicate) return
    const saved: Category = {
      id: category?.id ?? newId(),
      name: clean,
      emoji: emoji.trim() || '🏷️',
      kind,
      monthlyBudget: kind === 'expense' ? budget : null,
      fixed: kind === 'expense' && fixed,
      fallback: category?.fallback ?? false,
      archived: false,
      order: category?.order ?? Math.max(0, ...data.categories.map((c) => c.order)) + 1,
    }
    await db.categories.put(saved)
    if (onSaved) onSaved(saved)
    else toast({ text: category ? 'Cambios guardados' : `Categoría creada: ${clean}` })
    onClose()
  })

  async function remove() {
    if (!category) return
    if (used) await db.categories.update(category.id, { archived: true })
    else await db.categories.delete(category.id)
    toast({
      text: used ? `${category.name} archivada; sus movimientos se conservan` : `${category.name} eliminada`,
      actionLabel: 'Deshacer',
      onAction: () => void db.categories.put(category),
    })
    onClose()
  }

  return (
    <Dialog title={category ? 'Editar categoría' : kind === 'income' ? 'Nueva categoría de ingreso' : 'Nueva categoría'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="name-row">
          <label>Ícono<input value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="🏷️" maxLength={8} /></label>
          <label>Nombre<input data-autofocus required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        </div>
        {duplicate && (
          <p className="form-error" role="alert">
            Ya existe «{duplicate.name}»{duplicate.archived ? ' entre las archivadas. Puedes restaurarla desde Plan.' : '.'}
          </p>
        )}
        {kind === 'expense' && (
          <>
            <label>Presupuesto mensual<MoneyInput value={budget} onChange={setBudget} placeholder="Sin presupuesto" /></label>
            <label className="check">
              <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
              Es un gasto fijo (se paga una vez al mes, como el arriendo)
            </label>
          </>
        )}
        <Actions onDelete={category && (() => void remove())} deleteLabel={used ? 'Archivar' : 'Eliminar'} disabled={!clean || !!duplicate} />
      </form>
    </Dialog>
  )
}

export function GoalDialog({ goal, preset, onClose }: { goal?: Goal; preset?: Pick<Goal, 'name' | 'emoji'>; onClose: () => void }) {
  const { data, today, toast } = useApp()
  const [name, setName] = useState(goal?.name ?? preset?.name ?? '')
  const [emoji, setEmoji] = useState(goal?.emoji ?? preset?.emoji ?? '')
  const [target, setTarget] = useState<Cents | null>(goal?.targetAmount ?? null)
  const [monthly, setMonthly] = useState<Cents | null>(goal?.monthlyTarget ?? null)
  const [initial, setInitial] = useState<Cents | null>(goal?.initialAmount || null)
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const used = goal ? data.transactions.some((t) => t.targetId === goal.id) : false
  const clean = name.trim()
  // Firefox y Safari de escritorio muestran type="month" como texto libre.
  const validDeadline = deadline === '' || /^\d{4}-(0[1-9]|1[0-2])$/.test(deadline)

  const save = submit(async () => {
    if (!clean || !validDeadline) return
    await db.goals.put({
      id: goal?.id ?? newId(),
      name: clean,
      emoji: emoji.trim() || '🎯',
      targetAmount: target || null,
      monthlyTarget: monthly || null,
      deadline: deadline || null,
      initialAmount: initial ?? 0,
      archived: false,
    })
    toast({ text: goal ? 'Cambios guardados' : `Meta creada: ${clean}` })
    onClose()
  })

  async function remove() {
    if (!goal) return
    if (used) await db.goals.update(goal.id, { archived: true })
    else await db.goals.delete(goal.id)
    toast({
      text: used ? `${goal.name} archivada; sus movimientos se conservan` : `${goal.name} eliminada`,
      actionLabel: 'Deshacer',
      onAction: () => void db.goals.put(goal),
    })
    onClose()
  }

  return (
    <Dialog title={goal ? 'Editar meta' : 'Nueva meta de ahorro'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="name-row">
          <label>Ícono<input value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="🎯" maxLength={8} /></label>
          <label>Nombre<input data-autofocus={!preset} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        </div>
        <label>Ahorro mensual<MoneyInput data-autofocus={!!preset} value={monthly} onChange={setMonthly} placeholder="Cuánto quieres apartar al mes" /></label>
        <label>Total que quieres reunir (opcional)<MoneyInput value={target} onChange={setTarget} placeholder="Sin tope" /></label>
        <label>
          Mes límite (opcional)
          <input type="month" min={today.slice(0, 7)} placeholder="AAAA-MM" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        {!validDeadline && <p className="form-error" role="alert">Escribe el mes como AAAA-MM, por ejemplo {today.slice(0, 7)}.</p>}
        <label>Ya tengo ahorrado (opcional)<MoneyInput value={initial} onChange={setInitial} placeholder="0" /></label>
        <Actions onDelete={goal && (() => void remove())} deleteLabel={used ? 'Archivar' : 'Eliminar'} disabled={!clean || !validDeadline} />
      </form>
    </Dialog>
  )
}
