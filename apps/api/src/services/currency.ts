import {
  BASE_CURRENCY, CURRENCIES, FALLBACK_RATES, defaultCurrencySettings, readRates,
  type CurrencySettings, type Me, type Rates,
} from '@meridian/shared'
import { auditLogRepo, contentRepo } from '../repositories'
import { AppError } from '../http/errors'
import { collect } from '../http/validate'
import { nowISO } from '../store/db'
import { emulated } from '../store/firebase'

// Guide prices in a visitor's own currency.
//
// Nothing here touches what anyone is charged. The rupee figure is what Razorpay takes, what the
// invoice says and what the payout pays; this service only works out what to print beside it, so a
// guest reading a listing from Dubai does not have to open a converter.
//
// Rates come from a public service once a day. They are stored with the time they were fetched, so
// every converted price can say how old it is — a guide price that will not admit to being a guess
// is worse than no guide price at all.

/** The default source: free, no key, no sign-up, and it publishes its own update schedule. */
const DEFAULT_SOURCE = 'https://open.er-api.com/v6/latest/INR'

const source = () => process.env.EXCHANGE_RATES_URL || DEFAULT_SOURCE

/** Swapped out in tests, so nothing reaches the network. */
let fetchRates: (url: string) => Promise<unknown> = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`The rate service answered ${res.status}.`)
  return res.json()
}

/**
 * A development machine and the test run never call the rate service. Nobody is browsing those in
 * dirhams, an offline laptop would wait out the timeout on every nightly run, and a test that
 * silently depends on someone else's uptime is not a test.
 */
const offline = () => emulated && !fetcherSupplied && !process.env.EXCHANGE_RATES_URL

/** True once something has handed us a fetcher of its own — a test, or a different source. */
let fetcherSupplied = false

export const setRateFetcher = (fn: typeof fetchRates) => { fetchRates = fn; fetcherSupplied = true }

export interface RefreshResult {
  updated: boolean
  /** True when there was nothing to do — not a failure, and not worth reporting. */
  skipped: boolean
  source: CurrencySettings['ratesSource']
  detail: string
}

export const currencyService = {
  async settings(): Promise<CurrencySettings> {
    return (await contentRepo.settings()).currency ?? structuredClone(defaultCurrencySettings)
  },

  /**
   * Fetches today's rates and keeps them. A refresh that fails leaves the rates already stored
   * exactly as they were: yesterday's rate is a far better guide price than none, and a guest is
   * already being told how old it is.
   */
  async refresh(by: Me | null = null): Promise<RefreshResult> {
    const current = await this.settings()
    if (!current.enabled) return { updated: false, skipped: true, source: current.ratesSource, detail: 'guide prices are switched off' }
    if (offline()) return { updated: false, skipped: true, source: current.ratesSource, detail: 'this deployment does not call the rate service' }

    let rates: Rates | null = null
    let detail = ''
    try {
      rates = readRates(await fetchRates(source()))
      if (!rates) detail = 'the rate service answered in a shape we do not recognise'
    } catch (err) {
      detail = (err as Error).message.slice(0, 160)
    }

    if (!rates) {
      // Never replace real rates with the fallback table — that would silently make them worse.
      const fallingBack = !current.ratesUpdatedAt
      if (fallingBack) {
        await save({ ...current, rates: { ...FALLBACK_RATES }, ratesSource: 'fallback', ratesUpdatedAt: null }, by)
      }
      return { updated: false, skipped: false, source: 'fallback', detail: detail || 'rates could not be fetched' }
    }

    await save({ ...current, rates, ratesSource: 'live', ratesUpdatedAt: nowISO() }, by)
    return { updated: true, skipped: false, source: 'live', detail: `${Object.keys(rates).length} rates` }
  },

  /** What the control centre saves: which currencies are offered, the margin, and the switch. */
  async save(admin: Me, input: Partial<CurrencySettings>): Promise<CurrencySettings> {
    const current = await this.settings()
    const known = new Set(CURRENCIES.map((c) => c.code))
    const offered = Array.isArray(input.offered)
      ? [...new Set(input.offered.filter((c): c is string => typeof c === 'string' && known.has(c)))]
      : current.offered
    const marginPct = input.marginPct === undefined ? current.marginPct : Number(input.marginPct)

    collect({
      offered: Array.isArray(input.offered) && !input.offered.every((c) => known.has(c as string))
        ? 'One of those currencies is not one we can price in.'
        : null,
      marginPct: Number.isFinite(marginPct) && marginPct >= 0 && marginPct <= 10
        ? null
        : 'The margin must be between 0 and 10 percent.',
    })

    const next: CurrencySettings = {
      ...current,
      enabled: input.enabled === undefined ? current.enabled : !!input.enabled,
      // Rupees are always on offer whatever is ticked, because that is what everyone is charged in.
      offered: offered.filter((c) => c !== BASE_CURRENCY),
      marginPct,
    }
    await save(next, admin)
    return next
  },

  /** Puts the rates back to the built-in table — the way out of a bad refresh. */
  async useFallback(admin: Me): Promise<CurrencySettings> {
    const current = await this.settings()
    const next: CurrencySettings = { ...current, rates: { ...FALLBACK_RATES }, ratesSource: 'fallback', ratesUpdatedAt: null }
    await save(next, admin)
    return next
  },
}

async function save(next: CurrencySettings, by: Me | null) {
  await contentRepo.saveSetting('currency', next, by?.id ?? 0)
  if (by) await auditLogRepo.record(by, 'settings.currency', 'settings', 'currency')
}

/** Guards a currency code arriving from a query string or a header. */
export function readCurrency(code: string | undefined | null, settings: CurrencySettings): string {
  if (!code || !settings.enabled) return BASE_CURRENCY
  const upper = code.toUpperCase()
  if (upper === BASE_CURRENCY) return BASE_CURRENCY
  return settings.offered.includes(upper) && settings.rates[upper] > 0 ? upper : BASE_CURRENCY
}

export const currencyNotConfigured = () => new AppError(400, 'Guide prices in other currencies are switched off.')
