import { useRef, useState } from 'react'
import { useApp } from '../app-context'
import { Dialog } from '../components/ui'
import { parseBackup, serializeBackup, toCsv } from '../lib/backup'
import { dayLabel, toKey } from '../lib/dates'
import { db, defaultData, replaceData } from '../lib/db'
import { CURRENCIES } from '../lib/money'
import type { AppData } from '../lib/types'

function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function Settings() {
  const { data, today, toast } = useApp()
  const { settings, transactions } = data
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ data: AppData; kind: 'restore' | 'erase' } | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function backup() {
    const lastBackupAt = Date.now()
    download(serializeBackup({ ...data, settings: { ...settings, lastBackupAt } }), `finance-bro-copia-${today}.json`, 'application/json')
    await db.settings.update('main', { lastBackupAt })
  }

  async function pickFile(file: File | undefined) {
    setError(null)
    if (!file) return
    try {
      setPending({ data: parseBackup(await file.text()), kind: 'restore' })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.')
    }
  }

  async function confirm() {
    if (!pending) return
    try {
      await replaceData(pending.data)
      toast({ text: pending.kind === 'restore' ? 'Copia restaurada' : 'Datos borrados' })
    } catch {
      setError('No se pudo completar. Tus datos siguen como estaban.')
    }
    setPending(null)
  }

  return (
    <>
      <header className="page-head"><h1>Ajustes</h1></header>

      <section className="card form-card">
        <label>
          Moneda
          <select value={settings.currency} onChange={(e) => void db.settings.update('main', { currency: e.target.value })}>
            {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
          </select>
        </label>
        <p className="muted">Cambiarla no convierte los valores ya registrados.</p>
      </section>

      <section className="card">
        <h2>Copia de seguridad</h2>
        <p>
          Tus datos se guardan solo en este dispositivo y en este navegador. Si borras los datos del navegador, se pierden.
          Para pasarlos a otro dispositivo, guarda una copia aquí y restáurala allí.
        </p>
        <p className="muted">
          {settings.lastBackupAt ? `Última copia: ${dayLabel(toKey(new Date(settings.lastBackupAt)), today).toLowerCase()}.` : 'Todavía no has guardado ninguna copia.'}
        </p>
        <div className="button-row">
          <button className="primary" onClick={() => void backup()}>Guardar copia</button>
          <button onClick={() => fileRef.current?.click()}>Restaurar copia</button>
          <button disabled={transactions.length === 0} onClick={() => download(toCsv(data), `finance-bro-movimientos-${today}.csv`, 'text/csv;charset=utf-8')}>
            Exportar a Excel (CSV)
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void pickFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>

      <section className="card">
        <h2>Borrar todo</h2>
        <p>Elimina movimientos, metas, presupuestos y categorías personalizadas de este dispositivo.</p>
        <button className="danger" onClick={() => setPending({ kind: 'erase', data: { ...defaultData(), settings: { ...defaultData().settings, currency: settings.currency } } })}>
          Borrar mis datos
        </button>
      </section>

      {pending && (
        <Dialog title={pending.kind === 'restore' ? '¿Restaurar esta copia?' : '¿Borrar todos tus datos?'} onClose={() => setPending(null)}>
          <p>
            {pending.kind === 'restore'
              ? `La copia tiene ${pending.data.transactions.length} movimientos y sustituye los ${transactions.length} que hay en este dispositivo. No se combinan.`
              : `Se eliminarán ${transactions.length} movimientos. No se puede deshacer.`}
          </p>
          <div className="actions">
            <button onClick={() => setPending(null)}>Cancelar</button>
            <button className={pending.kind === 'erase' ? 'danger' : 'primary'} onClick={() => void confirm()}>
              {pending.kind === 'restore' ? 'Restaurar' : 'Borrar todo'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
