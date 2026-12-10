import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  BASE_CURRENCY, defaultCurrencySettings, displayPrice, formatMoney, offeredCurrencies, ratesAge,
  type Currency, type CurrencySettings,
} from '@meridian/shared'

// Reading prices in your own currency. The choice is remembered in this browser.
//
// This only ever changes what is printed. Every booking is charged in rupees, every invoice is in
// rupees and every payout is in rupees, so anywhere money has actually moved — or is about to —
// the page shows the rupee figure and uses `approx` to put the guide beside it, never instead of
// it. Use `price` only for a price someone is still deciding about.

const STORAGE_KEY = 'meridian.currency'

const read = () => {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

interface Value {
  /** The currency being shown. 'INR' whenever guide prices are off or nothing has been picked. */
  code: string
  setCode: (code: string) => void
  /** The currencies the control centre offers, for the picker. Always includes rupees. */
  currencies: Currency[]
  /** A browsing price, in the guest's currency where there is one. */
  price: (rupees: number | null | undefined) => string
  /** The rupee figure, always — for anything charged, invoiced, refunded or paid out. */
  rupees: (amount: number | null | undefined) => string
  /**
   * "about $352", to sit beside a rupee figure the guest is about to be charged. Empty string when
   * they are reading in rupees anyway, so a caller can drop it in without a condition.
   */
  approx: (rupees: number | null | undefined) => string
  /** True when prices on screen are converted, so a page can show the caveat. */
  converting: boolean
  /** "today", "2 days ago", or null when the rates have never been fetched. */
  age: string | null
}

const inRupees = (amount: number | null | undefined) => formatMoney(amount, BASE_CURRENCY)

const fallback: Value = {
  code: BASE_CURRENCY,
  setCode: () => {},
  currencies: [],
  price: inRupees,
  rupees: inRupees,
  approx: () => '',
  converting: false,
  age: null,
}

const MoneyContext = createContext<Value>(fallback)

export const useMoney = () => useContext(MoneyContext)

interface ProviderProps {
  settings?: CurrencySettings
  /** False in the host and admin portals, which deal in the money that actually moves. */
  enabled?: boolean
  children: ReactNode
}

export function MoneyProvider({ settings, enabled = true, children }: ProviderProps) {
  const config = settings ?? defaultCurrencySettings
  const live = enabled && config.enabled
  const [code, setCodeState] = useState(BASE_CURRENCY)

  const currencies = useMemo(() => (live ? offeredCurrencies(config) : []), [live, config])

  // A remembered currency the control centre has since stopped offering falls back to rupees
  // rather than showing a price at a rate nobody is maintaining.
  useEffect(() => {
    if (!live) return setCodeState(BASE_CURRENCY)
    const saved = read()
    setCodeState(saved && currencies.some((c) => c.code === saved) ? saved : BASE_CURRENCY)
  }, [live, currencies])

  const setCode = useCallback((next: string) => {
    setCodeState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // A browser refusing storage still gets the currency for this visit.
    }
  }, [])

  const value = useMemo<Value>(() => {
    const converting = live && code !== BASE_CURRENCY
    return {
      code,
      setCode,
      currencies,
      price: (rupees) => displayPrice(rupees, live ? code : BASE_CURRENCY, config).text,
      rupees: inRupees,
      approx: (rupees) => {
        if (!converting || rupees == null) return ''
        const shown = displayPrice(rupees, code, config)
        return shown.converted ? shown.text : ''
      },
      converting,
      age: ratesAge(config),
    }
  }, [code, setCode, currencies, config, live])

  return <MoneyContext.Provider value={value}>{children}</MoneyContext.Provider>
}

/** The picker itself, so the header and the client sites draw the same control. */
export function CurrencyPicker({ onPicked }: { onPicked?: () => void }) {
  const { code, setCode, currencies, age, converting } = useMoney()
  if (currencies.length < 2) return null

  return (
    <div>
      <p className="text-xs font-bold uppercase text-slate-500 mb-2">Currency</p>
      <div className="grid grid-cols-2 gap-2">
        {currencies.map((c) => (
          <button
            key={c.code} type="button"
            onClick={() => { setCode(c.code); onPicked?.() }}
            aria-pressed={c.code === code}
            className={`rounded-2xl p-3 text-left font-semibold text-slate-900 flex items-center justify-between gap-2 border-2 transition ${
              c.code === code ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <span className="min-w-0 truncate text-sm">{c.name} <span className="text-slate-400">({c.symbol.trim()})</span></span>
            {c.code === code && <i className="fa-solid fa-check text-brand-600 shrink-0" aria-hidden="true"></i>}
          </button>
        ))}
      </div>
      <p className="text-slate-500 mt-2 text-xs">
        {converting
          ? `Prices shown are a guide${age ? `, converted at rates from ${age}` : ''}. Every booking is charged in Indian rupees.`
          : 'Prices are shown and charged in Indian rupees.'}
      </p>
    </div>
  )
}
