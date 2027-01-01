import { useEffect, useRef } from 'react'
import { useApp } from '../app-context'
import { shiftPeriod, periodLabel, type Period } from '../lib/dates'
import { db } from '../lib/db'
import type { Status } from '../lib/report'
import type { Severity, Suggestion } from '../lib/suggestions'
import type { Cents, Transaction } from '../lib/types'
import { Icon, type IconName } from './Icon'

export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: [T, string][]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    // showModal enfoca el primer control; algunos formularios empiezan por otro.
    el.querySelector<HTMLElement>('[data-autofocus="true"]')?.focus()
  }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="dialog-title" onMouseDown={(e) => e.target === ref.current && ref.current.close()}>
      <div className="dialog-body">
        <h2 id="dialog-title">{title}</h2>
        {children}
      </div>
    </dialog>
  )
}

const STATUS: Record<Exclude<Status, 'none'>, { icon: IconName; label: string }> = {
  ok: { icon: 'check', label: 'En orden' },
  watch: { icon: 'alert', label: 'Atención' },
  over: { icon: 'stop', label: 'Superado' },
}

export function StatusTag({ status }: { status: Status }) {
  if (status === 'none') return <span className="tag">Sin presupuesto</span>
  return (
    <span className={`tag tag-${status}`}>
      <Icon name={STATUS[status].icon} />
      {STATUS[status].label}
    </span>
  )
}

/** Barra de avance. `marker` señala dónde debería ir hoy (0 a 1). */
export function Meter({ value, max, status = 'ok', label, marker }: {
  value: Cents
  max: Cents
  status?: Status
  label: string
  marker?: number
}) {
  const { money } = useApp()
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : value > 0 ? 1 : 0
  const text = `${money(value)} de ${money(max)}`
  return (
    <div className={`meter meter-${status}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(max, Math.max(0, value))} aria-valuetext={text}>
      <span style={{ width: `${ratio * 100}%` }} />
      {marker !== undefined && <i style={{ left: `${marker * 100}%` }} />}
    </div>
  )
}

const SEVERITY: Record<Severity, IconName> = { critical: 'stop', warning: 'alert', info: 'info', good: 'check' }

export function SuggestionList({ items }: { items: Suggestion[] }) {
  const { edit } = useApp()
  return (
    <ul className="suggestions">
      {items.map((s) => (
        <li key={s.id} className={`suggestion sev-${s.severity}`}>
          <Icon name={SEVERITY[s.severity]} />
          <div>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            {s.action?.kind === 'navigate' && <a href={`#${s.action.to}`}>{s.action.label}</a>}
            {s.action?.kind === 'split' && <SplitButton action={s.action} onOpen={edit} />}
          </div>
        </li>
      ))}
    </ul>
  )
}

function SplitButton({ action, onOpen }: {
  action: Extract<NonNullable<Suggestion['action']>, { kind: 'split' }>
  onOpen: ReturnType<typeof useApp>['edit']
}) {
  const { toast } = useApp()
  return (
    <button
      className="link"
      onClick={() =>
        onOpen({
          kind: 'category',
          type: 'expense',
          name: action.name,
          onSaved: async (category) => {
            await db.transactions.where('id').anyOf(action.txIds).modify({ targetId: category.id })
            toast({ text: `${action.txIds.length} gastos movidos a ${category.name}` })
          },
        })
      }
    >
      {action.label}
    </button>
  )
}

export function PeriodNav({ period, onChange, max }: { period: Period; onChange: (p: Period) => void; max: string }) {
  const next = shiftPeriod(period, 1)
  return (
    <div className="period">
      <button className="icon-button" aria-label="Periodo anterior" onClick={() => onChange(shiftPeriod(period, -1))}>
        <Icon name="left" />
      </button>
      <strong aria-live="polite">{periodLabel(period)}</strong>
      <button className="icon-button" aria-label="Periodo siguiente" disabled={next.start > max} onClick={() => onChange(next)}>
        <Icon name="right" />
      </button>
    </div>
  )
}

export function TxRow({ tx }: { tx: Transaction }) {
  const { data, money, edit } = useApp()
  const target = (tx.type === 'saving' ? data.goals : data.categories).find((x) => x.id === tx.targetId)
  const sign = tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''
  const kind = tx.type === 'saving' ? (tx.amount < 0 ? 'Retiro de ahorro' : 'Ahorro') : null
  return (
    <li>
      <button className="tx" onClick={() => edit({ kind: 'transaction', tx })}>
        <span className="emoji" aria-hidden="true">{target?.emoji ?? '❔'}</span>
        <span className="tx-text">
          <span>{target?.name ?? 'Sin categoría'}</span>
          {(tx.note || kind) && <small>{[kind, tx.note].filter(Boolean).join(' · ')}</small>}
        </span>
        <span className={`amount amount-${tx.type}`}>{sign}{money(Math.abs(tx.amount))}</span>
      </button>
    </li>
  )
}
