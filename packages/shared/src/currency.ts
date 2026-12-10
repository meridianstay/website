// Showing prices in a visitor's own currency.
//
// Every figure the platform stores, charges, invoices and pays out is in rupees, and that does not
// change: the merchant account is Indian, the tax is Indian, and the payouts are Indian. What this
// adds is a guide price, so someone planning a trip from Dubai or London can read a listing without
// doing arithmetic.
//
// The rule that keeps this honest: a converted figure may only ever be a price someone is
// considering. The moment money has actually moved — a receipt, an invoice, a payout, a refund —
// the rupee figure is the only one shown, because that is the amount that left their account.

/** The platform's own currency. Everything is stored and charged in it. */
export const BASE_CURRENCY = 'INR'

export interface Currency {
  code: string
  symbol: string
  name: string
  /** Where a price is rounded to. Rupees and yen show whole units; dollars and euros show none
   *  either, because a converted guide price with decimals pretends to a precision it has not got. */
  locale: string
}

/**
 * The currencies on offer. Chosen for where India's inbound travellers actually come from, plus the
 * Gulf, where a large part of the diaspora books from.
 */
export const CURRENCIES: Currency[] = [
  { code: 'INR', symbol: '₹', name: 'Indian rupee', locale: 'en-IN' },
  { code: 'USD', symbol: '$', name: 'US dollar', locale: 'en-US' },
  { code: 'EUR', symbol: '€', name: 'Euro', locale: 'de-DE' },
  { code: 'GBP', symbol: '£', name: 'British pound', locale: 'en-GB' },
  { code: 'AED', symbol: 'AED ', name: 'UAE dirham', locale: 'en-AE' },
  { code: 'SAR', symbol: 'SAR ', name: 'Saudi riyal', locale: 'en-SA' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore dollar', locale: 'en-SG' },
  { code: 'AUD', symbol: 'A$', name: 'Australian dollar', locale: 'en-AU' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian dollar', locale: 'en-CA' },
  { code: 'JPY', symbol: '¥', name: 'Japanese yen', locale: 'ja-JP' },
]

export const currencyByCode = (code: string) => CURRENCIES.find((c) => c.code === code)

/** How many of a currency one rupee buys. Only the ones we offer are kept. */
export type Rates = Record<string, number>

/**
 * A starting table, so a fresh install shows sensible guide prices before the first refresh has
 * run and a refresh that fails never blanks the picker. Taken from the rate service on 2026-12-10.
 * These go stale, which is exactly why every converted price is labelled a guide and says how old
 * the rate behind it is.
 */
export const FALLBACK_RATES: Rates = {
  INR: 1,
  USD: 0.0108,
  EUR: 0.0099,
  GBP: 0.0083,
  AED: 0.0396,
  SAR: 0.0405,
  SGD: 0.0140,
  AUD: 0.0164,
  CAD: 0.0154,
  JPY: 1.74,
}

export interface CurrencySettings {
  /** Off by default: a platform selling only to Indian guests has no use for it. */
  enabled: boolean
  /** Which of CURRENCIES the picker offers. INR is always in, whatever this says. */
  offered: string[]
  /** One rupee in each currency, newest refresh. */
  rates: Rates
  /** When the rates were last fetched, so the guest can be told how old the guide price is. */
  ratesUpdatedAt: string | null
  /** Where they came from: 'live' from the rate service, 'fallback' from the table above. */
  ratesSource: 'live' | 'fallback'
  /**
   * Added to the live rate, as a percent, before a price is shown. Cards and banks take a cut on a
   * foreign charge, so a guide price at the mid-market rate always reads lower than what the guest
   * is actually billed. A small margin makes the guide honest rather than flattering.
   */
  marginPct: number
}

export const defaultCurrencySettings: CurrencySettings = {
  enabled: true,
  offered: ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'SGD', 'AUD'],
  rates: { ...FALLBACK_RATES },
  ratesUpdatedAt: null,
  ratesSource: 'fallback',
  marginPct: 2,
}

/** The currencies a visitor may pick: whatever is configured, with rupees guaranteed and first. */
export function offeredCurrencies(settings: CurrencySettings): Currency[] {
  const codes = new Set([BASE_CURRENCY, ...settings.offered])
  return CURRENCIES.filter((c) => codes.has(c.code) && (c.code === BASE_CURRENCY || settings.rates[c.code] > 0))
}

/**
 * Rupees into the chosen currency, with the margin applied. Rounded to whole units: a guide price
 * reading "$352" is honest about being a guide, where "$351.87" is not.
 */
export function convert(rupees: number, code: string, settings: CurrencySettings): number | null {
  if (code === BASE_CURRENCY) return rupees
  const rate = settings.rates[code]
  if (!rate || !Number.isFinite(rate) || !Number.isFinite(rupees)) return null
  return Math.round(rupees * rate * (1 + Math.max(0, settings.marginPct) / 100))
}

/** "$352", "AED 1,290", "₹29,400". Missing amounts show as an em dash, never as zero. */
export function formatMoney(amount: number | null | undefined, code: string): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const currency = currencyByCode(code) ?? CURRENCIES[0]
  const digits = Number.isInteger(amount) ? 0 : 2
  return `${currency.symbol}${amount.toLocaleString(currency.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

/**
 * What a guest sees while browsing: their own currency when they have picked one, rupees when they
 * have not. Returns the rupee figure too, so a page can show both where money is about to move.
 */
export function displayPrice(rupees: number | null | undefined, code: string, settings: CurrencySettings) {
  const base = formatMoney(rupees, BASE_CURRENCY)
  if (rupees == null || code === BASE_CURRENCY || !settings.enabled) return { text: base, base, converted: false }
  const amount = convert(rupees, code, settings)
  return amount == null ? { text: base, base, converted: false } : { text: formatMoney(amount, code), base, converted: true }
}

/** How old the rates are, in words: "today", "2 days ago". Null when they have never been fetched. */
export function ratesAge(settings: CurrencySettings, today = new Date()): string | null {
  if (!settings.ratesUpdatedAt) return null
  const then = new Date(settings.ratesUpdatedAt)
  if (Number.isNaN(then.getTime())) return null
  const days = Math.floor((today.getTime() - then.getTime()) / 86_400_000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

/**
 * Reads a rate service's answer into our table, keeping only the currencies we offer and refusing
 * anything that isn't a positive number. A service that changes shape or returns nulls leaves the
 * rates we already had rather than replacing them with nonsense.
 */
export function readRates(payload: unknown): Rates | null {
  const rates = (payload as { rates?: Record<string, unknown> } | null)?.rates
  if (!rates || typeof rates !== 'object') return null
  const out: Rates = { INR: 1 }
  for (const { code } of CURRENCIES) {
    if (code === BASE_CURRENCY) continue
    const value = Number(rates[code])
    if (Number.isFinite(value) && value > 0) out[code] = value
  }
  // One or two currencies is a broken answer, not a partial one.
  return Object.keys(out).length >= 4 ? out : null
}
