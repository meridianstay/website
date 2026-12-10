import { type Quote } from '@meridian/shared'
import { useMoney } from '@meridian/ui'

type Priced = Pick<Quote, 'nights' | 'pricePerNight' | 'baseAmount' | 'extraGuestAmount' | 'serviceFee' | 'total'> & { extraGuests?: number; kind?: 'stay' | 'dayuse'; hours?: number | null }

/**
 * `discount` adds a coupon row. Pass `net` when the quote's total already has the coupon taken off
 * (as saved bookings do), otherwise it's subtracted here.
 */
export function PriceBreakdown({ quote, discount, net = false, deposit = 0 }: {
  quote: Priced; discount?: { label: string; amount: number }; net?: boolean
  /** A refundable damage deposit taken with this payment and held by us, if there is one. */
  deposit?: number
}) {
  const { price, rupees, converting } = useMoney()
  const total = net ? quote.total : quote.total - (discount?.amount ?? 0)
  // The deposit is not part of the total: it is not revenue, carries no tax, and is coming back.
  // It is on the card all the same, so it is spelled out as its own line and added to what is paid.
  const held = deposit > 0 && (
    <div className="flex justify-between text-slate-500">
      <dt>Refundable deposit<span className="block text-[11px] text-slate-400">Held by us, returned after check-out</span></dt>
      <dd className="tabular-nums">{price(deposit)}</dd>
    </div>
  )
  // Reading a quote in your own currency is the whole point; being charged a number you never saw
  // is not. Where the figures are converted, or where a deposit rides along, what will actually
  // leave the guest's account is written out underneath.
  const charged = (converting || deposit > 0) && (
    <p className="text-xs text-slate-500 pt-1">
      You will be charged {rupees(total + deposit)}{deposit > 0 ? `, of which ${rupees(deposit)} comes back` : ''}.
    </p>
  )
  if (quote.kind === 'dayuse') {
    return (
      <dl className="space-y-2 text-sm text-slate-600">
        <div className="flex justify-between"><dt>Day out{quote.hours ? ` · ${quote.hours} hours` : ''}</dt><dd className="tabular-nums">{price(quote.baseAmount)}</dd></div>
        {quote.extraGuestAmount > 0 && <div className="flex justify-between"><dt>Extra hours</dt><dd className="tabular-nums">{price(quote.extraGuestAmount)}</dd></div>}
        {discount && <div className="flex justify-between text-brand-700 font-semibold"><dt>{discount.label}</dt><dd className="tabular-nums">−{price(discount.amount)}</dd></div>}
        <div className="flex justify-between font-extrabold text-base text-slate-900 pt-3 border-t border-slate-200"><dt>Total</dt><dd className="tabular-nums">{price(total)}</dd></div>
        {held}
        {charged}
      </dl>
    )
  }
  return (
    <dl className="space-y-2 text-sm text-slate-600">
      <div className="flex justify-between">
        <dt>{price(quote.pricePerNight)} × {quote.nights} {quote.nights === 1 ? 'night' : 'nights'}</dt>
        <dd className="tabular-nums">{price(quote.baseAmount)}</dd>
      </div>
      {quote.extraGuestAmount > 0 && (
        <div className="flex justify-between">
          <dt>Extra guests{quote.extraGuests ? ` (${quote.extraGuests} × 15%)` : ''}</dt>
          <dd className="tabular-nums">{price(quote.extraGuestAmount)}</dd>
        </div>
      )}
      {quote.serviceFee > 0 && (
        <div className="flex justify-between">
          <dt>Service fee</dt>
          <dd className="tabular-nums">{price(quote.serviceFee)}</dd>
        </div>
      )}
      {discount && (
        <div className="flex justify-between text-brand-700 font-semibold">
          <dt>{discount.label}</dt>
          <dd className="tabular-nums">−{price(discount.amount)}</dd>
        </div>
      )}
      <div className="flex justify-between font-extrabold text-base text-slate-900 pt-3 border-t border-slate-200">
        <dt>Total</dt>
        <dd className="tabular-nums">{price(total)}</dd>
      </div>
      {held}
      {charged}
    </dl>
  )
}
