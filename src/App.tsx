import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppContext, type Editing, type ToastMessage } from './app-context'
import { CategoryDialog, GoalDialog, TransactionDialog } from './components/dialogs'
import { Icon, type IconName } from './components/Icon'
import { todayKey } from './lib/dates'
import { loadData } from './lib/db'
import { formatMoney } from './lib/money'
import { Evaluation } from './screens/Evaluation'
import { Home } from './screens/Home'
import { Movements } from './screens/Movements'
import { Plan } from './screens/Plan'
import { Settings } from './screens/Settings'

const SCREENS: { id: string; label: string; icon: IconName; view: () => React.ReactNode }[] = [
  { id: 'inicio', label: 'Registrar', icon: 'plus', view: Home },
  { id: 'movimientos', label: 'Movimientos', icon: 'list', view: Movements },
  { id: 'evaluacion', label: 'Evaluación', icon: 'gauge', view: Evaluation },
  { id: 'plan', label: 'Plan', icon: 'target', view: Plan },
  { id: 'ajustes', label: 'Ajustes', icon: 'sliders', view: Settings },
]

const currentHash = () => window.location.hash.slice(1)

export function App() {
  const [hash, setHash] = useState(currentHash)
  const [today, setToday] = useState(todayKey)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [message, setMessage] = useState<ToastMessage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number>(undefined)

  const data = useLiveQuery(() =>
    loadData().catch((e: unknown) => {
      setError(e instanceof Error ? e.message : String(e))
      return undefined
    }),
  )

  useEffect(() => {
    const onHash = () => {
      setHash(currentHash())
      window.scrollTo(0, 0)
    }
    // La app puede quedar abierta varios días: al volver a ella se revisa la fecha.
    const onVisible = () => setToday(todayKey())
    window.addEventListener('hashchange', onHash)
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const toast = useCallback((t: ToastMessage) => {
    window.clearTimeout(timer.current)
    setMessage(t)
    timer.current = window.setTimeout(() => setMessage(null), 6000)
  }, [])

  const context = useMemo(
    () => data && { data, today, toast, edit: setEditing, money: (c: number) => formatMoney(c, data.settings.currency) },
    [data, today, toast],
  )

  if (error) {
    return (
      <main className="boot">
        <h1>No se pudieron abrir tus datos</h1>
        <p>El navegador no permite guardar información. Comprueba que no estés en modo privado y recarga la página.</p>
        <p className="muted">{error}</p>
      </main>
    )
  }
  if (!context) return null

  const screen = SCREENS.find((s) => s.id === hash) ?? SCREENS[0]!
  const View = screen.view
  const close = () => setEditing(null)

  return (
    <AppContext value={context}>
      <div className="shell">
        <nav className="nav" aria-label="Secciones">
          <span className="brand">Finance Bro</span>
          {SCREENS.map((s) => (
            <a key={s.id} href={`#${s.id}`} aria-current={s === screen ? 'page' : undefined}>
              <Icon name={s.icon} />
              {s.label}
            </a>
          ))}
        </nav>
        <main className="main">
          <View />
        </main>
      </div>
      {editing?.kind === 'transaction' && <TransactionDialog tx={editing.tx} onClose={close} />}
      {editing?.kind === 'category' && <CategoryDialog {...editing} onClose={close} />}
      {editing?.kind === 'goal' && <GoalDialog {...editing} onClose={close} />}
      <div className="toast-area" role="status">
        {message && (
          <div className="toast">
            <span>{message.text}</span>
            {message.actionLabel && (
              <button
                onClick={() => {
                  setMessage(null)
                  message.onAction?.()
                }}
              >
                {message.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </AppContext>
  )
}
