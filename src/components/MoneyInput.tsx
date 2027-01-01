import { useLayoutEffect, useRef, useState } from 'react'
import { useApp } from '../app-context'
import { currencyInfo, formatInput, parseAmount } from '../lib/money'
import type { Cents } from '../lib/types'

interface Props {
  value: Cents | null
  onChange: (value: Cents | null) => void
  id?: string
  className?: string
  placeholder?: string
  autoFocus?: boolean
  inputRef?: React.RefObject<HTMLInputElement | null>
  onEnter?: () => void
  onBlur?: () => void
  'aria-label'?: string
  'data-autofocus'?: boolean
}

const digitsIn = (s: string) => s.replace(/\D/g, '').length

/** Campo de importe: pone los separadores de miles mientras se escribe. */
export function MoneyInput({ value, onChange, inputRef, onEnter, onBlur, ...rest }: Props) {
  const currency = useApp().data.settings.currency
  const live = currencyInfo(currency).decimals === 0
  const [text, setText] = useState(() => formatInput(value, currency))
  const own = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? own
  /** Dígitos a la derecha del cursor, para devolverlo a su sitio tras formatear. */
  const caret = useRef<number | null>(null)

  // Refleja cambios externos (guardar, deshacer) sin pisar lo que se escribe.
  if (parseAmount(text, currency) !== value) setText(formatInput(value, currency))

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || caret.current === null) return
    let pos = el.value.length
    for (let left = caret.current; left > 0 && pos > 0; pos--) if (/\d/.test(el.value[pos - 1]!)) left--
    el.setSelectionRange(pos, pos)
    caret.current = null
  }, [text, ref])

  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode={live ? 'numeric' : 'decimal'}
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const el = e.target
        const cents = parseAmount(el.value, currency)
        if (live) caret.current = digitsIn(el.value.slice(el.selectionStart ?? el.value.length))
        setText(live ? formatInput(cents, currency) : el.value)
        onChange(cents)
      }}
      onBlur={() => {
        setText(formatInput(value, currency))
        onBlur?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) {
          e.preventDefault()
          onEnter()
        }
      }}
    />
  )
}
