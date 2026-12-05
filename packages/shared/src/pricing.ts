import { addDays, daysBetween } from './dates'

/** Currency used across every app. */
export const CURRENCY = { code: 'INR', symbol: '₹', locale: 'en-IN' } as const

/** Guests pay only the stay price; BookYourGetaway earns a commission from the host's share. */
export const SERVICE_FEE = 0

/** Guests included in the nightly price; each extra guest adds 15%. */
export const BASE_GUESTS = 2
export const EXTRA_GUEST_RATE = 0.15

export const MAX_NIGHTS = 30

/** Hours a self-managed host has to accept a booking request. */
export const REQUEST_HOURS = 24
/** Minutes dates stay held while a guest completes payment. */
export const PAYMENT_HOLD_MINUTES = 15

/**
 * managed: BookYourGetaway maintains and manages the property; guests book instantly.
 * self:    the host manages it and approves each request.
 */
export type Management = 'managed' | 'self'

export interface CommissionRates {
  managedPct: number
  selfPct: number
  /**
   * The platform's convenience fee, as a percent of the booking total. It is earned the moment a
   * booking is paid, so a cancellation never returns more than the rest.
   */
  cancellationFeePct: number
}

export const defaultCommission: CommissionRates = { managedPct: 30, selfPct: 15, cancellationFeePct: 30 }

/** The convenience fee BookYourGetaway keeps on a cancellation (minor units). */
export const convenienceFeeMinor = (totalMinor: number, feePct: number) => Math.round((totalMinor * Math.max(0, feePct)) / 100)

export const commissionPct = (management: Management, rates: CommissionRates) => (management === 'managed' ? rates.managedPct : rates.selfPct)

/** BookYourGetaway's cut of a booking total (both in minor units, i.e. paise). */
export const commissionMinor = (totalMinor: number, pct: number) => Math.round((totalMinor * pct) / 100)

/** "₹6,500" or, when there are paise, "₹1,32,829.50" (Indian digit grouping). Missing amounts show as "—". */
export function formatPrice(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const digits = Number.isInteger(amount) ? 0 : 2
  return `${CURRENCY.symbol}${amount.toLocaleString(CURRENCY.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.max(1, daysBetween(checkIn, checkOut))
}

export interface Quote {
  nights: number
  pricePerNight: number
  baseAmount: number
  extraGuests: number
  extraGuestAmount: number
  serviceFee: number
  total: number
  /** Each night and what it cost, where the owner's seasonal rates made them differ. Empty otherwise. */
  nightly: NightRate[]
}

/**
 * A stretch of the year with a price of its own: Diwali, the monsoon, or every Friday and Saturday.
 * An owner sets as many as they like; a night takes its price from the last one that covers it, so
 * a narrow period written later beats a broad one written earlier.
 */
export interface RatePeriod {
  id: string
  /** What the owner calls it, shown to them and on the guest's breakdown. */
  label: string
  /** Both inclusive, YYYY-MM-DD. */
  from: string
  to: string
  pricePerNight: number
  /**
   * Which nights of the week it covers, 0 for Sunday through 6 for Saturday. Empty means every
   * night, which is how a season is written; [5, 6] is how a weekend rate is written.
   */
  days: number[]
}

export const RATE_PERIOD_LIMIT = 40

/** Whether a period covers a date. A night belongs to the date it starts on. */
export function periodCovers(period: RatePeriod, date: string): boolean {
  if (date < period.from || date > period.to) return false
  if (!period.days?.length) return true
  return period.days.includes(new Date(`${date}T00:00:00Z`).getUTCDay())
}

/** What one night costs: the last period that covers it, or the everyday price. */
export function nightlyRateFor(base: number, periods: RatePeriod[], date: string): { price: number; label: string | null } {
  for (let i = periods.length - 1; i >= 0; i--) {
    if (periodCovers(periods[i], date)) return { price: periods[i].pricePerNight, label: periods[i].label }
  }
  return { price: base, label: null }
}

/** Every night of a stay with what it costs, which is what the guest is shown when they differ. */
export function nightlyRates(base: number, periods: RatePeriod[], checkIn: string, checkOut: string): NightRate[] {
  const out: NightRate[] = []
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) {
    const { price, label } = nightlyRateFor(base, periods, d)
    out.push({ date: d, price, label })
  }
  return out
}

export interface NightRate {
  date: string
  price: number
  /** The period this night's price came from, or null where it is the everyday one. */
  label: string | null
}

/**
 * Price breakdown for a stay. The API recomputes this when a booking is made.
 *
 * `periods` are the owner's seasonal and weekend rates. With none, every night costs the same and
 * this behaves exactly as it did. `pricePerNight` is the average across the stay, which is what a
 * guest is quoted and what a later refund works from; `nightly` carries the real figures.
 */
export function quoteStay(pricePerNight: number, checkIn: string, checkOut: string, guests: number, periods: RatePeriod[] = []): Quote {
  const nights = nightsBetween(checkIn, checkOut)
  const nightly = periods.length ? nightlyRates(pricePerNight, periods, checkIn, checkOut) : []
  const baseAmount = nightly.length ? nightly.reduce((sum, n) => sum + n.price, 0) : pricePerNight * nights
  const average = nights > 0 ? Math.round(baseAmount / nights) : pricePerNight
  const extraGuests = Math.max(0, guests - BASE_GUESTS)
  const extraGuestAmount = Math.round(baseAmount * extraGuests * EXTRA_GUEST_RATE)
  return {
    nights,
    pricePerNight: average,
    baseAmount,
    extraGuests,
    extraGuestAmount,
    serviceFee: SERVICE_FEE,
    total: baseAmount + extraGuestAmount + SERVICE_FEE,
    nightly,
  }
}

/**
 * Refund when a guest cancels a paid, confirmed booking: everything up to 48 hours before check-in
 * (noon on the check-in date), otherwise everything except the first night — and never more than the
 * total minus the convenience fee, which is earned as soon as the booking is paid.
 */
export function guestRefundMinor(totalMinor: number, pricePerNightMinor: number, checkIn: string, feePct = 0, now = new Date()) {
  const checkInNoon = Date.parse(`${checkIn}T12:00:00+05:30`)
  const hoursLeft = (checkInNoon - now.getTime()) / 3_600_000
  const byPolicy = hoursLeft >= 48 ? totalMinor : Math.max(0, totalMinor - pricePerNightMinor)
  return Math.max(0, Math.min(byPolicy, totalMinor - convenienceFeeMinor(totalMinor, feePct)))
}

/**
 * Refund when a guest cancels a paid day-use booking: everything up to 48 hours before it starts,
 * half up to 24 hours before, nothing after that, less the convenience fee.
 */
export function dayUseRefundMinor(totalMinor: number, date: string, startTime: string, feePct = 0, now = new Date()) {
  const hoursLeft = (Date.parse(`${date}T${startTime}:00+05:30`) - now.getTime()) / 3_600_000
  const byPolicy = hoursLeft >= 48 ? totalMinor : hoursLeft >= 24 ? Math.round(totalMinor / 2) : 0
  return Math.max(0, Math.min(byPolicy, totalMinor - convenienceFeeMinor(totalMinor, feePct)))
}
