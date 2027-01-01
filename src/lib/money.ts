import type { Cents } from './types'

interface Currency {
  code: string
  name: string
  locale: string
  decimals: 0 | 2
}

export const CURRENCIES: Currency[] = [
  { code: 'COP', name: 'Peso colombiano', locale: 'es-CO', decimals: 0 },
  { code: 'USD', name: 'Dólar estadounidense', locale: 'en-US', decimals: 2 },
  { code: 'EUR', name: 'Euro', locale: 'es-ES', decimals: 2 },
  { code: 'MXN', name: 'Peso mexicano', locale: 'es-MX', decimals: 2 },
  { code: 'PEN', name: 'Sol peruano', locale: 'es-PE', decimals: 2 },
  { code: 'CLP', name: 'Peso chileno', locale: 'es-CL', decimals: 0 },
  { code: 'ARS', name: 'Peso argentino', locale: 'es-AR', decimals: 0 },
]

export const currencyInfo = (code: string) => CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[1]!

const ZONES: Record<string, string> = {
  'America/Bogota': 'COP',
  'America/Lima': 'PEN',
  'America/Santiago': 'CLP',
  'America/Mexico_City': 'MXN',
  'Europe/Madrid': 'EUR',
}

/** Moneda inicial según la zona horaria; se puede cambiar en Ajustes. */
export function guessCurrency(zone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  if (zone?.startsWith('America/Argentina') || zone === 'America/Buenos_Aires') return 'ARS'
  return ZONES[zone] ?? 'USD'
}

export function formatMoney(cents: Cents, code: string): string {
  const { locale, decimals } = currencyInfo(code)
  // Espacio irrompible: el símbolo nunca se separa del número al final de una línea.
  const text = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
    ...(decimals === 2 && cents % 100 !== 0 ? { minimumFractionDigits: 2 } : {}),
  }).format(cents / 100)
  return text.replace(/\s/g, '\u00a0')
}

/** Texto para un campo de importe, sin símbolo de moneda. */
export function formatInput(cents: Cents | null, code: string): string {
  if (cents === null) return ''
  const { locale, decimals } = currencyInfo(code)
  const hasDecimals = decimals === 2 && cents % 100 !== 0
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: decimals,
    useGrouping: 'always' as never,
  }).format(cents / 100)
}

const MAX_CENTS = 1e14

/**
 * Interpreta un importe escrito a mano. Acepta punto o coma tanto para miles
 * como para decimales: "25.000", "25,50", "1.234,56" o "$ 1,234.56".
 */
export function parseAmount(text: string, code: string): Cents | null {
  const clean = text.replace(/[^\d.,]/g, '')
  if (!/\d/.test(clean)) return null
  const last = Math.max(clean.lastIndexOf('.'), clean.lastIndexOf(','))
  const tail = last === -1 ? '' : clean.slice(last + 1)
  const mixed = clean.includes('.') && clean.includes(',')
  const repeated = last !== -1 && clean.indexOf(clean[last]!) !== last
  // En monedas sin decimales "25.00" es "25.000" a medio borrar, no 25 con decimales.
  const isDecimal = last !== -1 && tail.length <= 2 && !repeated && (mixed || currencyInfo(code).decimals === 2)
  const whole = (isDecimal ? clean.slice(0, last) : clean).replace(/\D/g, '') || '0'
  const cents = Number(whole) * 100 + (isDecimal && currencyInfo(code).decimals === 2 ? Number(tail.padEnd(2, '0')) : 0)
  return cents > MAX_CENTS ? MAX_CENTS : cents
}
