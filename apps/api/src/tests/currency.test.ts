import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BASE_CURRENCY, FALLBACK_RATES, convert, defaultCurrencySettings, displayPrice, formatMoney,
  offeredCurrencies, ratesAge, readRates, type CurrencySettings,
} from '@meridian/shared'
import { currencyService, readCurrency, setRateFetcher } from '../services/currency'
import { contentRepo } from '../repositories'
import { appError, createUser, resetDatabase } from './helpers'

// Guide prices in a visitor's own currency. The rule everything here protects: a converted figure
// is only ever a price someone is considering. Money that has moved is rupees and nothing else.

const settings = (over: Partial<CurrencySettings> = {}): CurrencySettings =>
  ({ ...structuredClone(defaultCurrencySettings), ...over })

describe('converting a price', () => {
  test('rupees pass through untouched, whatever the margin', () => {
    assert.equal(convert(29_400, BASE_CURRENCY, settings({ marginPct: 7 })), 29_400)
  })

  test('the margin is added, and the result is rounded to whole units', () => {
    const s = settings({ rates: { INR: 1, USD: 0.01 }, marginPct: 2 })
    // 29,400 × 0.01 × 1.02 = 299.88, which a guide price should show as 300, not 299.88.
    assert.equal(convert(29_400, 'USD', s), 300)
    assert.equal(convert(29_400, 'USD', settings({ rates: { INR: 1, USD: 0.01 }, marginPct: 0 })), 294)
  })

  test('a currency with no rate converts to nothing rather than to zero', () => {
    assert.equal(convert(5_000, 'BRL', settings()), null)
    assert.equal(convert(5_000, 'USD', settings({ rates: { INR: 1, USD: 0 } })), null)
  })

  test('a missing amount is an em dash, never a zero', () => {
    assert.equal(formatMoney(null, 'USD'), '—')
    assert.equal(formatMoney(undefined, BASE_CURRENCY), '—')
    assert.equal(formatMoney(Number.NaN, 'USD'), '—')
  })

  test('each currency is printed with its own symbol and grouping', () => {
    assert.equal(formatMoney(132_829, BASE_CURRENCY), '₹1,32,829', 'Indian digit grouping')
    assert.equal(formatMoney(1_250, 'USD'), '$1,250')
    assert.equal(formatMoney(1_250, 'AED'), 'AED 1,250')
  })
})

describe('what a guest is shown', () => {
  test('a price falls back to rupees when the currency cannot be converted', () => {
    const shown = displayPrice(29_400, 'BRL', settings())
    assert.equal(shown.converted, false)
    assert.equal(shown.text, '₹29,400')
  })

  test('the rupee figure comes back alongside, so a page can show what will be charged', () => {
    const shown = displayPrice(29_400, 'USD', settings({ rates: { INR: 1, USD: 0.01 }, marginPct: 0 }))
    assert.equal(shown.converted, true)
    assert.equal(shown.text, '$294')
    assert.equal(shown.base, '₹29,400', 'the amount actually taken is never lost')
  })

  test('switching guide prices off puts everyone back on rupees', () => {
    const shown = displayPrice(29_400, 'USD', settings({ enabled: false }))
    assert.equal(shown.converted, false)
    assert.equal(shown.text, '₹29,400')
  })

  test('rupees are always on offer, and a currency without a rate is not', () => {
    const codes = offeredCurrencies(settings({ offered: ['USD', 'EUR'], rates: { INR: 1, USD: 0.012 } })).map((c) => c.code)
    assert.deepEqual(codes, ['INR', 'USD'], 'EUR has no rate, so the picker does not offer it')
  })

  test('the age of the rates is said in words, so a guide price can admit what it is', () => {
    const now = new Date('2026-12-10T12:00:00Z')
    assert.equal(ratesAge(settings({ ratesUpdatedAt: '2026-12-10T06:00:00Z' }), now), 'today')
    assert.equal(ratesAge(settings({ ratesUpdatedAt: '2026-12-09T06:00:00Z' }), now), 'yesterday')
    assert.equal(ratesAge(settings({ ratesUpdatedAt: '2026-12-01T06:00:00Z' }), now), '9 days ago')
    assert.equal(ratesAge(settings({ ratesUpdatedAt: null }), now), null)
  })
})

describe('reading the rate service', () => {
  test('only the currencies we offer are kept, and only real numbers', () => {
    const rates = readRates({ rates: { USD: 0.0118, EUR: 0.0109, GBP: 0.0092, AED: 0.0433, ZZZ: 9, JPY: null } })
    assert.ok(rates)
    assert.equal(rates!.INR, 1)
    assert.equal(rates!.USD, 0.0118)
    assert.equal('ZZZ' in rates!, false, 'a currency we do not offer is dropped')
    assert.equal('JPY' in rates!, false, 'a null rate is not a rate')
  })

  test('an answer in a shape we do not know is refused rather than half-read', () => {
    assert.equal(readRates(null), null)
    assert.equal(readRates({}), null)
    assert.equal(readRates({ rates: 'nope' }), null)
    assert.equal(readRates({ rates: { USD: 0.0118 } }), null, 'one rate is a broken answer, not a partial one')
  })
})

describe('keeping the rates', () => {
  beforeEach(async () => {
    await resetDatabase()
    setRateFetcher(async () => ({ rates: { USD: 0.02, EUR: 0.03, GBP: 0.04, AED: 0.05 } }))
  })

  test('a refresh stores the rates and says when they were fetched', async () => {
    const result = await currencyService.refresh()
    assert.equal(result.updated, true)
    const stored = await currencyService.settings()
    assert.equal(stored.rates.USD, 0.02)
    assert.equal(stored.ratesSource, 'live')
    assert.ok(stored.ratesUpdatedAt)
  })

  test('a refresh that fails keeps the rates we already had', async () => {
    await currencyService.refresh()
    const before = await currencyService.settings()

    setRateFetcher(async () => { throw new Error('the rate service is down') })
    const result = await currencyService.refresh()

    assert.equal(result.updated, false)
    const after = await currencyService.settings()
    assert.equal(after.rates.USD, before.rates.USD, 'yesterday’s rate beats no rate')
    assert.equal(after.ratesUpdatedAt, before.ratesUpdatedAt, 'and it still says how old it is')
  })

  test('rupees cannot be switched off, however the currencies are saved', async () => {
    const admin = await createUser('admin')
    const saved = await currencyService.save(admin.me, { offered: ['INR', 'USD'] })
    assert.deepEqual(saved.offered, ['USD'])
    assert.deepEqual(offeredCurrencies(saved).map((c) => c.code)[0], BASE_CURRENCY)
  })

  test('a currency we cannot price in, and a silly margin, are refused', async () => {
    const admin = await createUser('admin')
    assert.ok((await appError(() => currencyService.save(admin.me, { offered: ['USD', 'XYZ'] }))).fields.offered)
    assert.ok((await appError(() => currencyService.save(admin.me, { marginPct: 40 }))).fields.marginPct)
    assert.ok((await appError(() => currencyService.save(admin.me, { marginPct: -1 }))).fields.marginPct)
  })

  test('a deployment that never calls the rate service says so, and is not a failure', async () => {
    // The nightly summary reports failures, not a quiet development machine, so these are apart.
    const skipped = await currencyService.refresh()
    assert.equal(skipped.skipped, false, 'a fetcher was supplied, so this one really runs')

    const admin = await createUser('admin')
    await currencyService.save(admin.me, { enabled: false })
    const off = await currencyService.refresh()
    assert.equal(off.updated, false)
    assert.equal(off.skipped, true, 'switched off is nothing to do, not a problem to report')
  })

  test('a refresh that fails is reported as a failure, not as nothing to do', async () => {
    setRateFetcher(async () => { throw new Error('the rate service is down') })
    const result = await currencyService.refresh()
    assert.equal(result.skipped, false)
    assert.match(result.detail, /down/)
  })

  test('the built-in rates are the way back from a bad refresh', async () => {
    const admin = await createUser('admin')
    await currencyService.refresh()
    const back = await currencyService.useFallback(admin.me)
    assert.equal(back.ratesSource, 'fallback')
    assert.equal(back.ratesUpdatedAt, null)
    assert.equal(back.rates.USD, FALLBACK_RATES.USD)
  })

  test('the settings reach the website, because a visitor has to be able to pick', async () => {
    const settings = await contentRepo.settings()
    assert.ok(settings.currency, 'currency is part of the site settings')
    assert.equal(settings.currency.enabled, true)
  })
})

describe('a currency code arriving from outside', () => {
  test('anything not on offer is read as rupees rather than trusted', () => {
    const s = settings({ offered: ['USD'], rates: { INR: 1, USD: 0.012 } })
    assert.equal(readCurrency('usd', s), 'USD', 'case does not matter')
    assert.equal(readCurrency('EUR', s), BASE_CURRENCY, 'not offered')
    assert.equal(readCurrency('<script>', s), BASE_CURRENCY)
    assert.equal(readCurrency('', s), BASE_CURRENCY)
    assert.equal(readCurrency(null, s), BASE_CURRENCY)
    assert.equal(readCurrency('USD', settings({ enabled: false })), BASE_CURRENCY, 'switched off means rupees')
  })
})
