import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { formatDate, formatDateRange, formatPrice, formatTime, HOUSE_RULES, minutesOf, quoteDayUse, quoteStay, REQUEST_HOURS, type PaymentMethod, type PropertyDetail } from '@meridian/shared'
import { ApiError, api } from '@meridian/shared/client'
import { ErrorNote, Spinner, useAuth, useT } from '@meridian/ui'
import { PriceBreakdown } from '../components/PriceBreakdown'
import { bookingQuery, partyLabel, readBooking } from '../lib/booking'
import { useSite } from '../lib/site'
import { useBrand } from '@meridian/ui'
import { CheckoutDismissed, payWithRazorpay } from '../lib/razorpay'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const METHODS: { value: PaymentMethod; label: string; icon: string }[] = [
  { value: 'upi', label: 'UPI', icon: 'mobile-screen-button' },
  { value: 'card', label: 'Credit / debit card', icon: 'credit-card' },
  { value: 'netbanking', label: 'Net banking', icon: 'building-columns' },
]

export function Checkout() {
  const t = useT()
  const brand = useBrand()
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const choice = readBooking(params)
  const { checkIn, checkOut, party } = choice
  const guests = party.adults + party.children
  const isDay = choice.kind === 'dayuse'
  const [property, setProperty] = useState<PropertyDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState({ phone: user?.phone ?? '', email: user?.email ?? '', requests: '', method: 'upi' as PaymentMethod, agreed: false })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<null | 'booking' | 'paying' | 'verifying'>(null)
  const [coupon, setCoupon] = useState<{ code: string; discount: number; label: string } | null>(null)
  const [couponInput, setCouponInput] = useState('')
  const [couponError, setCouponError] = useState<string | null>(null)
  const [checkingCoupon, setCheckingCoupon] = useState(false)
  const { paymentsOnline, deposits } = useSite()
  useDocumentTitle('Book your stay')

  useEffect(() => {
    api.property(slug).then((r) => setProperty(r.property)).catch((e: ApiError) => setLoadError(e.message))
  }, [slug])

  if (loadError) return <div className="max-w-3xl mx-auto px-5 py-12"><ErrorNote message={loadError} /></div>
  if (!property) return <Spinner />

  const backToStay = `/stays/${property.slug}`
  const day = property.dayUseSettings
  const max = isDay ? property.gatheringCapacity ?? property.maxGuests : property.maxGuests
  const guestsOk = guests >= 1 && guests <= max && (party.pets === 0 || property.houseRules.pets)
  const datesTaken = !isDay && checkIn && checkOut && property.bookedRanges.some((r) => r.checkIn < checkOut && r.checkOut > checkIn)
  const choiceOk = isDay ? !!(day && checkIn && choice.startTime && choice.hours >= day.blockHours) : !!(property.overnight && checkIn && checkOut)
  if (!choiceOk || !guestsOk || datesTaken) {
    return (
      <div className="max-w-xl mx-auto px-5 py-16 text-center space-y-4">
        <h1 className="text-2xl font-extrabold text-slate-900">{datesTaken ? 'Those dates were just booked' : 'Choose your dates first'}</h1>
        <p className="text-sm text-slate-500">
          {datesTaken ? t('checkout.takenNights') : isDay ? `Pick a date, start time and up to ${max} guests.` : `Pick check-in and check-out dates and up to ${max} guests.`}
        </p>
        <Link to={backToStay} className="inline-block bg-slate-900 text-white text-xs font-bold py-3 px-6 rounded-2xl">Back to {property.title}</Link>
      </div>
    )
  }

  const quote = isDay
    ? (() => {
        const q = quoteDayUse(day!, choice.hours)
        return { nights: 0, pricePerNight: q.basePrice, baseAmount: q.basePrice, extraGuests: 0, extraGuestAmount: q.extraAmount, serviceFee: 0, total: q.total, kind: 'dayuse' as const, hours: choice.hours }
      })()
    : quoteStay(property.priceNow, checkIn, checkOut, guests, property.ratePeriods ?? [])
  // A deposit is only taken when it can be taken online. With payments off, or deposits switched
  // off, it goes back to being cash at the door and the note below says exactly that.
  const held = paymentsOnline && deposits.enabled ? Math.min(property.securityDeposit, deposits.maxAmount) : 0
  const endTime = isDay ? `${String(Math.floor((minutesOf(choice.startTime) + choice.hours * 60) / 60)).padStart(2, '0')}:${String((minutesOf(choice.startTime) + choice.hours * 60) % 60).padStart(2, '0')}` : ''
  const changeLink = `${backToStay}?${bookingQuery(choice)}`
  const instant = property.management === 'managed'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const errors: Record<string, string> = {}
    if (!/^\+?[\d\s-]{8,20}$/.test(form.phone.trim())) errors.contactPhone = t('checkout.badPhone')
    if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(form.email.trim())) errors.contactEmail = t('checkout.badEmail')
    if (!form.agreed) errors.agreed = t('checkout.acceptTerms')
    setFieldErrors(errors)
    if (Object.keys(errors).length) return

    setSubmitting('booking')
    setSubmitError(null)
    let code: string | null = null
    try {
      const { booking, payment } = await api.createBooking({
        couponCode: coupon?.code,
        propertyId: property.id, checkIn, checkOut: isDay ? '' : checkOut, guests, paymentMethod: form.method, contactPhone: form.phone.trim(), contactEmail: form.email.trim(), specialRequests: form.requests.trim(),
        kind: choice.kind, startTime: isDay ? choice.startTime : undefined, hours: isDay ? choice.hours : undefined, ...party,
      })
      code = booking.code
      if (payment) {
        setSubmitting('paying')
        const result = await payWithRazorpay(payment, { title: property.title, user, phone: form.phone, method: form.method })
        setSubmitting('verifying')
        await api.confirmPayment(booking.code, result)
      }
      navigate(`/booking/${booking.code}`, { replace: true })
    } catch (err) {
      // Once the booking exists, its page shows where things stand (and lets them finish paying while the dates are held).
      if (code) {
        const notice = err instanceof CheckoutDismissed ? null : (err as Error).message
        return navigate(`/booking/${code}`, { replace: true, state: { notice } })
      }
      const e = err as ApiError
      setFieldErrors(e.fields ?? {})
      setSubmitError(e.message)
      setSubmitting(null)
    }
  }

  const applyCoupon = async () => {
    setCheckingCoupon(true)
    setCouponError(null)
    try {
      const r = await api.checkCoupon(couponInput.trim(), quote.total, choice.kind)
      setCoupon({ code: r.code, discount: r.discount, label: r.label })
    } catch (e) {
      setCouponError((e as Error).message)
    } finally {
      setCheckingCoupon(false)
    }
  }

  const input = 'w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500'

  return (
    <div className="max-w-[1180px] mx-auto px-5 py-10">
      <Link to={changeLink} className="text-xs font-bold text-slate-600 hover:text-slate-900 inline-flex items-center space-x-2 mb-6">
        <i className="fa-solid fa-arrow-left" aria-hidden="true"></i><span>{t('checkout.backToStay')}</span>
      </Link>
      <h1 className="text-3xl font-extrabold text-slate-900 mb-8">{instant ? 'Confirm and pay' : 'Request to book'}</h1>

      <form onSubmit={submit} noValidate className="grid grid-cols-1 lg:grid-cols-5 gap-10">
        <div className="lg:col-span-3 space-y-6">
          <section className="bg-white rounded-3xl p-6 border border-slate-200 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">{t('checkout.yourTrip')}</h2>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {isDay ? (
                <div><dt className="text-xs font-bold uppercase text-slate-400">Day out</dt><dd className="font-semibold text-slate-900">{formatDate(checkIn, { weekday: 'short', month: 'short', day: 'numeric' })} · {formatTime(choice.startTime)}–{formatTime(endTime)} ({choice.hours} h)</dd></div>
              ) : (
                <div><dt className="text-xs font-bold uppercase text-slate-400">Dates</dt><dd className="font-semibold text-slate-900">{formatDateRange(checkIn, checkOut)}</dd><dd className="text-xs text-slate-500">Check-in {formatTime(property.checkInTime)} · check-out {formatTime(property.checkOutTime)}</dd></div>
              )}
              <div><dt className="text-xs font-bold uppercase text-slate-400">Guests</dt><dd className="font-semibold text-slate-900">{partyLabel(party)}</dd></div>
            </dl>
            <Link to={changeLink} className="text-xs font-bold text-brand-700 underline">{isDay ? 'Change date, time or guests' : 'Change dates or guests'}</Link>
          </section>

          <section className="bg-white rounded-3xl p-6 border border-slate-200 space-y-3">
            <h2 className="text-lg font-bold text-slate-900">{t('stay.houseRules')}</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              {HOUSE_RULES.map((r) => (
                <li key={r.key} className="flex items-center gap-2 text-slate-700">
                  <i className={`fa-solid ${property.houseRules[r.key] ? 'fa-circle-check text-brand-600' : 'fa-circle-xmark text-rose-500'}`} aria-hidden="true"></i>
                  {property.houseRules[r.key] ? r.yes : r.no}
                </li>
              ))}
            </ul>
            {property.houseRules.notes && <p className="text-sm text-slate-600 bg-slate-50 rounded-xl p-3 whitespace-pre-line">{property.houseRules.notes}</p>}
            {property.securityDeposit > 0 && (
              held > 0 ? (
                <div className="text-sm text-slate-700 bg-amber-50 rounded-xl p-3 space-y-1">
                  <p>
                    <i className="fa-solid fa-shield-halved text-amber-600 mr-2" aria-hidden="true"></i>
                    A refundable damage deposit of <span className="font-bold">{formatPrice(held)}</span> is taken with this
                    payment and held by {brand.name}{brand.accent} — not by the owner.
                  </p>
                  <p className="text-slate-600">
                    It goes back to you in full within {deposits.claimHours} hours of check-out. If the owner claims against
                    it in that time, you will be told what for and can accept or ask us to look into it. Cancel, and you get
                    the whole deposit back whatever the stay itself refunds.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-slate-700 bg-amber-50 rounded-xl p-3"><i className="fa-solid fa-shield-halved text-amber-600 mr-2" aria-hidden="true"></i>A refundable security deposit of <span className="font-bold">{formatPrice(property.securityDeposit)}</span> is paid to the host at check-in and returned at check-out.</p>
              )
            )}
          </section>

          <section className="bg-white rounded-3xl p-6 border border-slate-200 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">{t('checkout.contact')}</h2>
            <div>
              <label htmlFor="phone" className="block text-xs font-bold uppercase text-slate-500 mb-1">{t('booking.contactPhone')}</label>
              <input id="phone" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" aria-invalid={!!fieldErrors.contactPhone} aria-describedby="phone-help" className={input} />
              <p id="phone-help" className={`text-xs mt-1 ${fieldErrors.contactPhone ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>{fieldErrors.contactPhone ?? t('checkout.phoneWhy')}</p>
            </div>
            <div>
              <label htmlFor="email" className="block text-xs font-bold uppercase text-slate-500 mb-1">{t('booking.contactEmail')}</label>
              <input id="email" type="email" autoComplete="email" inputMode="email" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.com"
                aria-invalid={!!fieldErrors.contactEmail} aria-describedby="email-help" className={input} />
              <p id="email-help" className={`text-xs mt-1 ${fieldErrors.contactEmail ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>{fieldErrors.contactEmail ?? t('checkout.emailWhy')}</p>
            </div>
            <div>
              <label htmlFor="requests" className="block text-xs font-bold uppercase text-slate-500 mb-1">{t('checkout.messageHost')}</label>
              <textarea id="requests" rows={3} maxLength={500} value={form.requests} onChange={(e) => setForm({ ...form, requests: e.target.value })} placeholder={t('checkout.requestsPlaceholder')} className={input} />
            </div>
          </section>

          <section className="bg-white rounded-3xl p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Payment</h2>
              {paymentsOnline ? (
                <span className="text-[10px] font-extrabold uppercase bg-brand-100 text-brand-700 px-2.5 py-1 rounded-full"><i className="fa-solid fa-lock mr-1" aria-hidden="true"></i>{t('checkout.securedBy')}</span>
              ) : (
                <span className="text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full">{t('checkout.testMode')}</span>
              )}
            </div>
            <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <legend className="sr-only">{t('checkout.paymentMethod')}</legend>
              {METHODS.map((m) => (
                <label key={m.value} className={`border-2 rounded-2xl p-4 flex items-center space-x-3 cursor-pointer text-sm font-bold ${form.method === m.value ? 'border-brand-500 bg-brand-50/50 text-slate-900' : 'border-slate-200 text-slate-700'}`}>
                  <input type="radio" name="method" value={m.value} checked={form.method === m.value} onChange={() => setForm({ ...form, method: m.value })} className="accent-brand-600" />
                  <i className={`fa-solid fa-${m.icon} text-brand-600`} aria-hidden="true"></i>
                  <span>{m.label}</span>
                </label>
              ))}
            </fieldset>
            <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
              <i className="fa-solid fa-circle-info mr-1.5" aria-hidden="true"></i>
              {!paymentsOnline
                ? `${t('checkout.testModeNote')} ${instant ? t('checkout.confirmedStraightAway') : t('checkout.requestGoesToHost')}.`
                : instant
                  ? t('checkout.razorpayNote')
                  : t('checkout.authoriseNote', { hours: REQUEST_HOURS })}
            </p>
          </section>

          <div className="bg-brand-50 border border-brand-100 rounded-2xl p-4 text-sm text-slate-700">
            <p className="font-bold text-slate-900"><i className="fa-solid fa-shield-heart text-brand-600 mr-2" aria-hidden="true"></i>{t('stay.promise')}</p>
            <p className="text-xs mt-1">If the host cancels or the place isn’t as described, we refund you in full and help you find another stay. No booking fees. Cancel up to 48 hours before check-in and everything but our convenience fee comes back.</p>
          </div>

          <label className="flex items-start space-x-3 text-sm text-slate-600">
            <input type="checkbox" checked={form.agreed} onChange={(e) => setForm({ ...form, agreed: e.target.checked })} className="mt-1 accent-brand-600" aria-invalid={!!fieldErrors.agreed} />
            <span>
              I agree to the <Link to="/terms" className="underline font-semibold">terms</Link>, the <Link to="/cancellation-policy" className="underline font-semibold">cancellation policy</Link> and the house rules above.
              {fieldErrors.agreed && <span className="block text-xs text-rose-600 font-semibold mt-1">{fieldErrors.agreed}</span>}
            </span>
          </label>

          {submitError && !fieldErrors.contactPhone && !fieldErrors.contactEmail && <ErrorNote message={submitError} />}
          {fieldErrors.checkIn && (
            <Link to={backToStay} className="text-sm font-bold text-brand-700 underline">{t('checkout.pickNewDates')}</Link>
          )}

          <button type="submit" disabled={!!submitting} className="w-full bg-gradient-to-r from-brand-600 to-brand-500 hover:from-brand-700 hover:to-brand-600 disabled:from-slate-400 disabled:to-slate-400 text-white font-bold py-4 rounded-2xl shadow-xl shadow-brand-500/20 text-sm transition">
            {submitting === 'booking' ? (instant ? 'Holding your dates…' : 'Sending request…')
              : submitting === 'paying' ? 'Waiting for payment…'
              : submitting === 'verifying' ? 'Confirming payment…'
              : instant ? (paymentsOnline ? `Pay ${formatPrice(quote.total - (coupon?.discount ?? 0))} and book` : 'Confirm booking')
              : 'Request to book'}
          </button>
        </div>

        <aside className="lg:col-span-2">
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-6 lg:sticky lg:top-28">
            <div className="flex items-center space-x-4 pb-6 border-b border-slate-100">
              <img src={property.image} alt="" className="w-24 h-20 rounded-2xl object-cover" />
              <div>
                <p className="text-[10px] font-bold uppercase text-brand-600">{property.type}</p>
                <p className="font-bold text-slate-900 text-sm">{property.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{property.location}</p>
              </div>
            </div>
            <PriceBreakdown quote={quote} deposit={held} discount={coupon ? { label: `Coupon ${coupon.code}`, amount: coupon.discount } : undefined} />

            <div className="pt-4 border-t border-slate-100">
              {coupon ? (
                <p className="text-sm text-brand-700 font-semibold flex items-center justify-between gap-2">
                  <span><i className="fa-solid fa-ticket mr-2" aria-hidden="true"></i>{coupon.code} · {coupon.label}</span>
                  <button type="button" onClick={() => { setCoupon(null); setCouponInput('') }} className="text-xs text-slate-500 underline">Remove</button>
                </p>
              ) : (
                <div className="flex gap-2">
                  <label className="flex-1">
                    <span className="sr-only">{t('booking.coupon')}</span>
                    <input value={couponInput} onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(null) }} placeholder="Coupon code"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-mono uppercase focus:outline-none focus:border-brand-500" />
                  </label>
                  <button type="button" disabled={!couponInput.trim() || checkingCoupon} onClick={applyCoupon}
                    className="bg-slate-900 disabled:bg-slate-300 text-white text-xs font-bold px-4 rounded-xl">{checkingCoupon ? 'Checking…' : 'Apply'}</button>
                </div>
              )}
              {couponError && <p role="alert" className="text-xs text-rose-600 font-semibold mt-1.5">{couponError}</p>}
            </div>

            <BookingModeNote instant={instant} />
            <p className="text-xs text-slate-400">Prices in Indian rupees, with no booking fees. Cancel up to 48 hours before check-in and everything but our convenience fee comes back.</p>
          </div>
        </aside>
      </form>
    </div>
  )
}

/** Explains instant booking (BookYourGetaway-managed) versus requests (host-managed). */
export function BookingModeNote({ instant }: { instant: boolean }) {
  const t = useT()
  return instant ? (
    <p className="text-xs text-slate-600 bg-brand-50 rounded-xl p-3 flex gap-2">
      <i className="fa-solid fa-bolt text-brand-600 mt-0.5" aria-hidden="true"></i>
      <span><span className="font-bold text-slate-900">{t('checkout.instantBook')}</span> {t('checkout.managedNote')}</span>
    </p>
  ) : (
    <p className="text-xs text-slate-600 bg-amber-50 rounded-xl p-3 flex gap-2">
      <i className="fa-solid fa-hourglass-half text-amber-600 mt-0.5" aria-hidden="true"></i>
      <span><span className="font-bold text-slate-900">{t('checkout.requestToBook')}</span> The host confirms within {REQUEST_HOURS} hours. You’re not charged unless they accept.</span>
    </p>
  )
}
