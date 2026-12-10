import {
  addDays, bookingUnlocked, bookingWhen, countedGuests, couponDiscount, dayUseRefundMinor, discountedPrice, formatPrice, formatTime, isTime, minutesOf, quoteDayUse, type GuestBreakdown, type NotificationEvent,
  commissionMinor, commissionPct, daysBetween, guestRefundMinor, isISODate, MAX_NIGHTS, PAYMENT_HOLD_MINUTES, quoteStay, REQUEST_HOURS,
  todayISO, type BookingDetail, type Me, type PaymentMethod, type PaymentRequest,
} from '@meridian/shared'
import { randomInt } from 'node:crypto'
import { auditLogRepo, bookingsRepo, contentRepo, couponsRepo, keptMinor, NightsTakenError, propertiesRepo, toBooking, usersRepo, type BookingDoc } from '../repositories'
import { nowISO } from '../store/db'
import { AppError, notFound } from '../http/errors'
import { notifyService } from './notify'
import { siteOrigin } from '../http/origin'
import { clientSiteService } from './clientSites'
import { depositToHold, setDepositAnnouncer, setDepositRefunder } from './deposits'
import { checkEmail, checkPhone, collect, str } from '../http/validate'
import { paymentGateway, paymentsService, type GatewayConfig, type GatewayPayment } from './payments'
import { invoiceService } from './invoices'
import { messageService } from './messages'
import { subscriptionService } from './subscriptions'

// Booking rules: valid dates, capacity, availability, server-side pricing, commission, and the two booking modes:
//   managed listings book instantly (paid in full at checkout);
//   self-managed listings send a request the host accepts within REQUEST_HOURS (payment authorised, charged on accept).
// Without Razorpay keys the same flows run in test mode, without taking money.

export const PAYMENT_METHODS: PaymentMethod[] = ['upi', 'card', 'netbanking']

// No 0/O or 1/I so codes are easy to read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const newBookingCode = () => `BMG-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`

export interface BookingRequest {
  propertyId: number; checkIn: string; checkOut: string; guests: number
  paymentMethod: string; contactPhone: string; specialRequests: string
  /** Where the confirmation goes. Most guests sign in by phone, so this is often the only address we have. */
  contactEmail: string
  /** stay (default) or dayuse. Day use books `hours` from `startTime` on `checkIn`. */
  kind?: string; startTime?: string; hours?: number; couponCode?: string
  adults?: number; children?: number; infants?: number; pets?: number
}

const toHHMM = (mins: number) => (mins >= 24 * 60 ? '' : `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`)

const datesTaken = () =>
  new AppError(409, 'Some of those nights were just booked. Please choose different dates.', { checkIn: 'Those dates are no longer available.' })

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString()

/** When a host must answer by: 24 hours, but never after noon on check-in day (or a day-use start time, IST), and at least an hour. */
export function requestDeadline(checkIn: string, now = Date.now(), startTime = '12:00') {
  const checkInNoon = Date.parse(`${checkIn}T${startTime}:00+05:30`)
  return new Date(Math.max(now + 3_600_000, Math.min(now + REQUEST_HOURS * 3_600_000, checkInNoon))).toISOString()
}

/** Splits what the platform keeps into commission and host payout. */
const split = (b: Pick<BookingDoc, 'commissionPct'>, keptMinor: number) => {
  const commission = commissionMinor(keptMinor, b.commissionPct)
  return { commissionMinor: commission, hostPayoutMinor: keptMinor - commission }
}

/** What the guest's card is charged: the stay, plus any damage deposit held alongside it. */
const chargedMinor = (b: Pick<BookingDoc, 'totalMinor' | 'depositHeldMinor'>) => b.totalMinor + (b.depositHeldMinor ?? 0)

function paymentRequest(cfg: GatewayConfig, b: BookingDoc): PaymentRequest {
  return { provider: 'razorpay', keyId: cfg.keyId, orderId: b.razorpayOrderId!, amount: chargedMinor(b), currency: 'INR', captureNow: b.instantBook }
}

/**
 * Returns money to the guest. Test bookings and uncaptured authorisations need no call (Razorpay releases
 * those itself). If Razorpay refuses, the amount is recorded as pending so an admin can retry.
 */
async function refund(b: BookingDoc, amountMinor: number) {
  if (amountMinor <= 0 || b.paymentStatus === 'test' || !b.razorpayPaymentId) return
  const cfg = await paymentsService.storedConfig()
  try {
    if (!cfg) throw new Error('Razorpay keys are missing')
    const payment = await paymentGateway().fetchPayment(cfg, b.razorpayPaymentId)
    if (payment.status === 'authorized') return // never captured: released automatically
    await paymentGateway().refund(cfg, b.razorpayPaymentId, amountMinor)
  } catch (err) {
    await bookingsRepo.setFields(b.code, { refundPendingMinor: amountMinor })
    await auditLogRepo.record(null, 'payment.refund_failed', 'booking', b.code, { amountMinor, reason: err instanceof Error ? err.message : 'unknown' })
  }
}

/**
 * A stay that never happened returns the whole deposit, on top of whatever the stay itself refunds.
 * The deposit is not a cancellation fee and is never kept: there is nothing yet to have damaged.
 * Safe to call on a booking that holds nothing.
 */
async function releaseDeposit(b: BookingDoc, why: string) {
  const held = b.depositHeldMinor ?? 0
  if (held <= 0 || (b.depositState !== 'held' && b.depositState !== 'none' && b.depositState !== undefined)) return
  // Only a captured deposit is money that has to come back; an authorisation lapses by itself.
  if (b.depositState === 'held') await refund(b, held)
  await bookingsRepo.setFields(b.code, {
    depositState: 'returned', depositAwardedMinor: 0, depositReturnedMinor: b.depositState === 'held' ? held : 0,
    depositDecision: `Returned in full: ${why}.`, depositDecidedAt: nowISO(), depositClaimBy: null,
  })
}

/** Status for a payment that's being given back in full. */
const returnedStatus = (b: BookingDoc) =>
  b.paymentStatus === 'test' ? 'test' as const : b.paymentStatus === 'paid' ? 'refunded' as const : b.paymentStatus === 'authorized' ? 'released' as const : b.paymentStatus

// The deposit service decides what happens to the money; this module is the only thing that can
// actually move it or speak to the guest, so it hands those two in rather than importing in a ring.
setDepositRefunder(refund)
setDepositAnnouncer((event, b, extra) => announce(event, b, extra))

let lastSweep = 0


/** Everything a message about a booking can mention. */
function bookingTokens(b: BookingDoc) {
  const site = siteOrigin()
  return {
    code: b.code,
    property: b.property.title,
    dates: bookingWhen(toBooking(b, todayISO())),
    guests: String(b.guests),
    total: formatPrice(b.totalMinor / 100),
    address: b.address || '',
    hostName: b.host?.name ?? '',
    hostPhone: b.host?.phone ?? '',
    guestName: b.guest.name,
    checkInTime: formatTime(b.checkInTime),
    answerBy: b.expiresAt ? new Date(b.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '',
    refund: formatPrice(b.refundedMinor / 100),
    fee: formatPrice((b.totalMinor - b.refundedMinor) / 100),
    link: `${site}/booking/${b.code}`,
  }
}

/** Tells the guest or the host what just happened. Failures are logged, never thrown. */
/**
 * Raises the tax invoice for a booking that is now paid for, or the credit note for one that has
 * been refunded. Never allowed to fail the thing that caused it: a guest's booking must not break
 * because an invoice could not be written, and the register can be put right afterwards.
 */
/** The payment states that mean the money is really in (`test` is a booking made with payments off). */
const SETTLED_PAYMENTS: BookingDoc['paymentStatus'][] = ['paid', 'released', 'test']

async function invoiceFor(b: BookingDoc) {
  try {
    if (b.status === 'Cancelled') {
      if (b.refundedMinor > 0) await invoiceService.creditNote(b.code, b.refundedMinor / 100)
      return
    }
    if (b.status === 'Confirmed' && SETTLED_PAYMENTS.includes(b.paymentStatus)) {
      await invoiceService.forPaidBooking(b.code)
      // The two now have a booking between them, so any conversation they already had stops
      // covering up phone numbers: they have each other's details on the booking anyway.
      await messageService.markBooked(b.propertyId, b.guestId).catch(() => {})
    }
  } catch (err) {
    console.error('invoice', b.code, (err as Error).message)
  }
}

async function announce(event: NotificationEvent, b: BookingDoc, extra: Record<string, string> = {}) {
  const toHost = event === 'booking.requested' || event === 'booking.hostCancelled'
  const who = toHost
    ? { name: b.host?.name ?? 'there', email: b.host?.email || null, phone: b.host?.phone || null }
    : { name: b.guest.name, email: b.guest.email, phone: b.guest.phone ?? b.contactPhone }
  const tokens = { ...bookingTokens(b), ...extra }
  if (toHost) tokens.link = `${siteOrigin()}/host/bookings`
  await notifyService.send(event, who, tokens, b.code)
}

/**
 * Where a guest is sent to write their review. A guest who booked at the client's own website goes
 * back there, not to the marketplace: they came for that business, and their words are worth most
 * on that business's own page. Everyone else goes to the listing.
 */
export const reviewInviteLink = (brandUrl: string | null, slug: string) =>
  `${brandUrl || siteOrigin()}/stays/${slug}#reviews`

export const bookingService = {
  async create(guest: Me, uid: string, req: BookingRequest): Promise<{ booking: BookingDetail; payment: PaymentRequest | null }> {
    const today = todayISO()
    const kind = req.kind === 'dayuse' ? 'dayuse' : 'stay'
    const { checkIn, contactPhone, specialRequests } = req
    const contactEmail = str(req.contactEmail).trim().toLowerCase()
    const party: GuestBreakdown = {
      adults: Number(req.adults ?? req.guests), children: Number(req.children ?? 0), infants: Number(req.infants ?? 0), pets: Number(req.pets ?? 0),
    }
    const guests = countedGuests(party)
    const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
    collect({
      guests: whole(party.adults, 1, 100) ? (whole(party.children, 0, 50) ? null : 'Check the number of children.') : 'Add at least one adult.',
      infants: whole(party.infants, 0, 5) ? null : 'At most 5 infants.',
      pets: whole(party.pets, 0, 3) ? null : 'At most 3 pets.',
      paymentMethod: PAYMENT_METHODS.includes(req.paymentMethod as PaymentMethod) ? null : 'Choose a payment method.',
      contactPhone: checkPhone(contactPhone),
      // Without this the confirmation has nowhere to go: phone sign-in leaves the account with no address.
      contactEmail: checkEmail(contactEmail),
      specialRequests: specialRequests.length > 500 ? 'Keep special requests under 500 characters.' : null,
    })

    const property = await propertiesRepo.get(req.propertyId)
    if (!property || property.status !== 'Approved') throw new AppError(404, 'This stay isn’t available for booking.')
    if (property.hostId === guest.id) throw new AppError(400, 'You can’t book your own listing.')
    if (party.pets > 0 && !property.houseRules.pets) collect({ pets: 'This property doesn’t allow pets.' })

    let slot: { checkOut: string; nights: number; startTime: string | null; endTime: string | null; hours: number | null
      pricePerNightMinor: number; baseMinor: number; extraMinor: number; totalMinor: number; deadline: string }
    if (kind === 'dayuse') {
      const d = property.dayUse
      if (!d.enabled) throw new AppError(400, 'This property doesn’t offer day use.')
      const hours = Number(req.hours)
      const start = req.startTime ?? ''
      const end = isTime(start) && Number.isInteger(hours) ? toHHMM(minutesOf(start) + hours * 60) : ''
      const capacity = property.gatheringCapacity ?? property.maxGuests
      const nowIST = new Date(Date.now() + 5.5 * 3_600_000).toISOString()
      collect({
        checkIn: !isISODate(checkIn) ? 'Choose a date.' : checkIn < today ? 'The date can’t be in the past.'
          : checkIn === today && isTime(start) && `${checkIn}T${start}` <= nowIST.slice(0, 16) ? 'Choose a start time later today.' : null,
        startTime: !isTime(start) ? 'Choose a start time.' : minutesOf(start) < minutesOf(d.opensAt) ? `Day use starts from ${formatTime(d.opensAt)}.` : null,
        hours: !Number.isInteger(hours) || hours < d.blockHours ? `Book at least ${d.blockHours} hours.`
          : !end || minutesOf(start) + hours * 60 > minutesOf(d.closesAt) ? `Day use ends by ${formatTime(d.closesAt)}.` : null,
        guests: guests > capacity ? `Up to ${capacity} people for day use.` : null,
      })
      const q = quoteDayUse({ blockHours: d.blockHours, price: discountedPrice(d.priceMinor / 100, property.discountPct), extraHourPrice: d.extraHourMinor / 100 }, hours)
      slot = {
        checkOut: addDays(checkIn, 1), nights: 0, startTime: start, endTime: end, hours,
        pricePerNightMinor: Math.round(q.basePrice * 100), baseMinor: Math.round(q.basePrice * 100), extraMinor: Math.round(q.extraAmount * 100),
        totalMinor: Math.round(q.total * 100),
        deadline: requestDeadline(checkIn, Date.now(), start),
      }
    } else {
      const checkOut = req.checkOut
      const datesValid = isISODate(checkIn) && isISODate(checkOut)
      if (!property.overnight) throw new AppError(400, 'This property only offers day use.')
      collect({
        checkIn: !datesValid ? 'Choose your check-in and check-out dates.' : checkIn < today ? 'Check-in can’t be in the past.' : null,
        checkOut: datesValid && checkOut <= checkIn ? 'Check-out must be after check-in.'
          : datesValid && daysBetween(checkIn, checkOut) > MAX_NIGHTS ? `Stays can be at most ${MAX_NIGHTS} nights.` : null,
        guests: guests > property.maxGuests ? `This stay fits up to ${property.maxGuests} guests.` : null,
      })
      // The browser shows a preview; the price charged is always recalculated here.
      const q = quoteStay(discountedPrice(property.pricePerNightMinor / 100, property.discountPct), checkIn, checkOut, guests, property.ratePeriods ?? [])
      slot = {
        checkOut, nights: q.nights, startTime: null, endTime: null, hours: null, pricePerNightMinor: Math.round(q.pricePerNight * 100),
        baseMinor: Math.round(q.baseAmount * 100), extraMinor: Math.round(q.extraGuestAmount * 100), totalMinor: Math.round(q.total * 100),
        deadline: requestDeadline(checkIn),
      }
    }

    // Coupons are checked again here, so a stale or edited code can't change the price.
    let couponCode: string | null = null
    let discountMinor = 0
    if (req.couponCode) {
      const coupon = await couponsRepo.find(req.couponCode)
      const result = coupon ? couponDiscount(coupon, { total: slot.totalMinor / 100, kind, today }) : { reason: 'We don’t know that code.' }
      if ('reason' in result) collect({ couponCode: result.reason })
      else if (!(await couponsRepo.claim(coupon!.code))) collect({ couponCode: 'This code has just been fully used.' })
      else {
        couponCode = coupon!.code
        discountMinor = Math.round(result.discount * 100)
      }
    }

    const totalMinor = slot.totalMinor - discountMinor
    const instant = (property.management ?? 'self') === 'managed'
    const rates = (await contentRepo.settings()).commission
    // A client on a paid plan has already paid BookYourGetaway for the year, so their bookings carry no
    // commission. Free clients pay per booking as they always have. The rate is written onto the
    // booking as it stands today, so a plan that lapses later never reaches back into one already made.
    const waived = (await subscriptionService.entitlementsOf(property.hostId)).commissionFree
    const pct = waived ? 0 : commissionPct(property.management ?? 'self', rates)
    const cfg = await paymentsService.activeConfig()
    const status = cfg ? 'AwaitingPayment' : instant ? 'Confirmed' : 'Requested'
    // A deposit is only ever taken online. With payments off it stays what it always was: cash at
    // the door, which the listing and the confirmation both still say.
    const depositHeldMinor = await depositToHold(property.securityDepositMinor, !!cfg)
    const code = newBookingCode()
    const [guestDoc, hostDoc] = await Promise.all([usersRepo.findByUid(uid), usersRepo.findById(property.hostId)])
    // A guest who signed in by phone has no address on their account until now.
    if (guestDoc && !guestDoc.email) await usersRepo.update(uid, { email: contactEmail }).catch(() => {})
    try {
      await bookingsRepo.create({
        code, propertyId: property.id, guestId: guest.id, checkIn, checkOut: slot.checkOut, nights: slot.nights, guests, currency: 'INR',
        pricePerNightMinor: slot.pricePerNightMinor, baseMinor: slot.baseMinor,
        // For day use this is the extra hours; for stays, the extra-guest charge.
        extraGuestMinor: slot.extraMinor, serviceFeeMinor: 0, totalMinor,
        commissionPct: pct, cancellationFeePct: rates.cancellationFeePct, ...split({ commissionPct: pct }, totalMinor),
        paymentMethod: req.paymentMethod as PaymentMethod, contactPhone, contactEmail, specialRequests: specialRequests || null,
        status, paymentStatus: cfg ? 'created' : 'test',
        expiresAt: status === 'AwaitingPayment' ? inMinutes(PAYMENT_HOLD_MINUTES) : status === 'Requested' ? slot.deadline : null,
        couponCode, discountMinor,
        kind, startTime: slot.startTime, endTime: slot.endTime, hours: slot.hours, guestBreakdown: party,
        securityDepositMinor: property.securityDepositMinor, checkInTime: property.checkInTime, checkOutTime: property.checkOutTime,
        depositState: 'none', depositHeldMinor,
      }, property, guestDoc!, hostDoc)
    } catch (err) {
      if (couponCode) await couponsRepo.release(couponCode)
      if (err instanceof NightsTakenError) throw kind === 'dayuse'
        ? new AppError(409, err.message || 'Those hours were just booked. Please choose another time.', { startTime: err.message || 'Those hours are no longer available.' })
        : datesTaken()
      throw err
    }

    let booking = (await bookingsRepo.find(code))!
    if (!cfg) {
      // No payment gateway, so the booking is already in its final state and can be announced now.
      await announce(booking.status === 'Requested' ? 'booking.requested' : 'booking.confirmed', booking)
      await invoiceFor(booking)
    }
    if (cfg) {
      try {
        const order = await paymentGateway().createOrder(cfg, {
          amountMinor: totalMinor + depositHeldMinor, receipt: code, capture: instant,
          notes: { booking: code, listing: property.title.slice(0, 200), ...(depositHeldMinor ? { deposit: String(depositHeldMinor) } : {}) },
        })
        await bookingsRepo.setFields(code, { razorpayOrderId: order.id })
        booking = { ...booking, razorpayOrderId: order.id }
      } catch (err) {
        // Free the dates (and the coupon) straight away if the payment can't start.
        await bookingsRepo.transition(code, ['AwaitingPayment'], () => ({ status: 'Cancelled', cancelledAt: nowISO(), paymentStatus: 'failed' }))
        if (couponCode) await couponsRepo.release(couponCode)
        throw err
      }
    }
    return { booking: toBooking(booking, today), payment: cfg ? paymentRequest(cfg, booking) : null }
  },

  /** Payment details again, for a guest who closed the payment window before finishing. */
  async resumePayment(guest: Me, code: string): Promise<PaymentRequest> {
    const b = await bookingsRepo.find(code)
    if (!b || b.guestId !== guest.id) throw notFound('booking')
    if (b.status !== 'AwaitingPayment' || !b.razorpayOrderId || (b.expiresAt && b.expiresAt < nowISO())) {
      throw new AppError(400, 'This checkout has expired. Please start the booking again.')
    }
    const cfg = await paymentsService.storedConfig()
    if (!cfg) throw new AppError(503, 'Online payments are switched off right now.')
    return paymentRequest(cfg, b)
  },

  /** Called by the browser after Razorpay Checkout succeeds. The signature proves the payment is genuine. */
  async confirmPayment(guest: Me, code: string, input: { orderId: string; paymentId: string; signature: string }) {
    const b = await bookingsRepo.find(code)
    if (!b || b.guestId !== guest.id) throw notFound('booking')
    const cfg = await paymentsService.storedConfig()
    if (!cfg || !b.razorpayOrderId) throw new AppError(400, 'This booking doesn’t take online payment.')
    if (input.orderId !== b.razorpayOrderId || !paymentsService.verifyCheckout(cfg, input.orderId, input.paymentId, input.signature)) {
      throw new AppError(400, 'We couldn’t verify that payment. If money was taken, it will be returned automatically.')
    }
    const payment = await paymentGateway().fetchPayment(cfg, input.paymentId)
    await this.applyPayment(cfg, b, payment)
    return toBooking((await bookingsRepo.find(code))!, todayISO())
  },

  /**
   * Moves a booking on once its payment is authorised or captured. Safe to run more than once for the same
   * payment (the browser and the webhook both call it).
   */
  async applyPayment(cfg: GatewayConfig, b: BookingDoc, payment: GatewayPayment) {
    if (payment.order_id !== b.razorpayOrderId) return
    if (payment.status === 'failed') {
      if (b.status === 'AwaitingPayment') await bookingsRepo.setFields(b.code, { paymentStatus: 'failed' })
      return
    }
    if (payment.status !== 'authorized' && payment.status !== 'captured') return
    if (b.status !== 'AwaitingPayment') {
      // Already handled, or the booking lapsed before payment arrived: give the money back.
      if (b.razorpayPaymentId !== payment.id) {
        if (payment.status === 'captured') await paymentGateway().refund(cfg, payment.id, payment.amount).catch(() => {})
        await auditLogRepo.record(null, 'payment.returned', 'booking', b.code, { paymentId: payment.id, reason: `booking ${b.status}` })
      }
      return
    }
    if (payment.amount !== chargedMinor(b)) throw new AppError(400, 'The amount paid doesn’t match this booking. It will be refunded.')

    let status = payment.status
    if (b.instantBook && status === 'authorized') {
      await paymentGateway().capture(cfg, payment.id, chargedMinor(b)).catch(async (err) => {
        if ((await paymentGateway().fetchPayment(cfg, payment.id)).status !== 'captured') throw err
      })
      status = 'captured'
    }
    const now = nowISO()
    // The deposit counts as held only once the money is really captured; an authorisation on a
    // request that may still be declined is not money anybody is holding.
    const heldNow = (b.depositHeldMinor ?? 0) > 0 && status === 'captured' ? { depositState: 'held' as const } : {}
    const moved = await bookingsRepo.transition(b.code, ['AwaitingPayment'], () => b.instantBook
      ? { status: 'Confirmed', paymentStatus: 'paid', razorpayPaymentId: payment.id, confirmedAt: now, expiresAt: null, ...heldNow }
      : { status: 'Requested', paymentStatus: status === 'captured' ? 'paid' : 'authorized', razorpayPaymentId: payment.id, expiresAt: requestDeadline(b.checkIn), ...heldNow })
    if (!moved && status === 'captured') {
      const current = await bookingsRepo.find(b.code)
      if (current?.razorpayPaymentId !== payment.id) await paymentGateway().refund(cfg, payment.id, payment.amount).catch(() => {})
      return
    }
    if (moved) {
      const fresh = (await bookingsRepo.find(b.code))!
      await announce(fresh.status === 'Requested' ? 'booking.requested' : 'booking.confirmed', fresh)
      await invoiceFor(fresh)
    }
  },

  /** Razorpay webhook: finishes bookings whose browser closed before confirming. */
  async handleWebhook(rawBody: string, signature: string) {
    const cfg = await paymentsService.storedConfig()
    if (!cfg || !paymentsService.verifyWebhook(cfg, rawBody, signature)) throw new AppError(400, 'Invalid signature.')
    const event = JSON.parse(rawBody) as { event?: string; payload?: { payment?: { entity?: GatewayPayment } } }
    const payment = event.payload?.payment?.entity
    if (!payment?.order_id) return
    const b = await bookingsRepo.findByOrder(payment.order_id)
    if (b) await this.applyPayment(cfg, b, payment)
  },

  /** A booking the user may see: their own, one at their listing, or any for admins. */
  async get(user: Me, code: string) {
    await this.sweepSoon()
    const b = await bookingsRepo.find(code)
    if (!b || !(b.guestId === user.id || b.hostId === user.id || user.role === 'admin')) throw notFound('booking')
    return toBooking(b, todayISO())
  },

  async listForGuest(guest: Me) {
    await this.sweepSoon()
    return bookingsRepo.listForGuest(guest.id, todayISO())
  },

  async listForHost(host: Me) {
    await this.sweepSoon()
    return bookingsRepo.listForHost(host.id, todayISO())
  },

  /**
   * Guests can cancel until the day before check-in. Paid stays are refunded up to 48 hours before
   * check-in, otherwise minus the first night; paid day use in full up to 48 hours before, half up to 24 hours
   * before, nothing later. BookYourGetaway's convenience fee (a percent of the total, set in Settings) is earned as
   * soon as the booking is paid, so a refund never returns more than the rest. Requests and unpaid checkouts
   * are cancelled free.
   */
  async cancelByGuest(guest: Me, code: string) {
    const today = todayISO()
    let refundMinor = 0
    const before = await bookingsRepo.transition(code, ['AwaitingPayment', 'Requested', 'Confirmed'], (b) => {
      if (b.guestId !== guest.id || b.checkIn <= today) return null
      refundMinor = b.status === 'Confirmed'
        ? (b.kind === 'dayuse'
          ? dayUseRefundMinor(b.totalMinor, b.checkIn, b.startTime ?? '12:00', b.cancellationFeePct)
          : guestRefundMinor(b.totalMinor, b.pricePerNightMinor, b.checkIn, b.cancellationFeePct))
        : b.status === 'Requested' ? b.totalMinor : 0
      const kept = b.status === 'Confirmed' ? b.totalMinor - refundMinor : 0
      return {
        status: 'Cancelled', cancelledAt: nowISO(), refundedMinor: refundMinor, ...split(b, kept),
        paymentStatus: b.status === 'AwaitingPayment' ? b.paymentStatus : b.paymentStatus === 'test' ? 'test'
          : refundMinor === 0 ? b.paymentStatus : refundMinor < b.totalMinor ? 'partially_refunded' : returnedStatus(b),
      }
    })
    if (!before) throw new AppError(400, 'This booking can’t be cancelled. Stays can be cancelled until the day before check-in.')
    await refund(before, refundMinor)
    await releaseDeposit(before, 'the booking was cancelled')
    // A coupon on a booking that was never confirmed can be used again.
    if (before.couponCode && !before.confirmedAt) await couponsRepo.release(before.couponCode)
    const cancelled = (await bookingsRepo.find(code))!
    await announce('booking.cancelled', cancelled)
    await invoiceFor(cancelled)
    // The host only hears about bookings they had actually been told about.
    if (before.status !== 'AwaitingPayment') await announce('booking.hostCancelled', cancelled)
    return toBooking(cancelled, today)
  },

  /** The host accepts a request: the payment is captured and the stay confirmed. */
  async accept(host: Me, code: string) {
    const b = await bookingsRepo.find(code)
    if (!b || b.hostId !== host.id) throw notFound('booking')
    if (b.status !== 'Requested') throw new AppError(400, 'This request has already been answered or has expired.')
    if (b.expiresAt && b.expiresAt < nowISO()) {
      await this.expire(b)
      throw new AppError(400, `This request expired: requests must be answered within ${REQUEST_HOURS} hours.`)
    }
    let paymentStatus = b.paymentStatus
    if (b.paymentStatus === 'authorized') {
      const cfg = await paymentsService.storedConfig()
      if (!cfg) throw new AppError(503, 'Razorpay keys are missing, so the payment can’t be collected. Ask an admin to check Settings → Payments.')
      await paymentGateway().capture(cfg, b.razorpayPaymentId!, chargedMinor(b)).catch(async (err) => {
        if ((await paymentGateway().fetchPayment(cfg, b.razorpayPaymentId!)).status !== 'captured') throw err
      })
      paymentStatus = 'paid'
    }
    const now = nowISO()
    const moved = await bookingsRepo.transition(code, ['Requested'], () => ({
      status: 'Confirmed', paymentStatus, confirmedAt: now, decidedAt: now, expiresAt: null,
      // The money is captured now, so the deposit is genuinely being held from this moment.
      ...((b.depositHeldMinor ?? 0) > 0 && paymentStatus === 'paid' ? { depositState: 'held' as const } : {}),
    }))
    if (!moved) {
      // The guest withdrew at the same moment: return what was just captured.
      if (paymentStatus === 'paid' && b.paymentStatus === 'authorized') await refund({ ...b, paymentStatus: 'paid' }, chargedMinor(b))
      throw new AppError(409, 'The guest withdrew this request.')
    }
    const confirmed = (await bookingsRepo.find(code))!
    await announce('booking.accepted', confirmed)
    return toBooking(confirmed, todayISO())
  },

  /** The host declines a request: the guest's payment is released in full. */
  async decline(host: Me, code: string, reason: string) {
    if (reason.length > 300) collect({ reason: 'Keep the message under 300 characters.' })
    const before = await bookingsRepo.transition(code, ['Requested'], (b) => b.hostId !== host.id ? null : ({
      status: 'Declined', decidedAt: nowISO(), declineReason: reason || null, expiresAt: null, paymentStatus: returnedStatus(b),
      refundedMinor: b.paymentStatus === 'paid' ? b.totalMinor : 0, ...split(b, 0),
    }))
    if (!before) throw new AppError(400, 'This request has already been answered or has expired.')
    await refund(before, before.totalMinor)
    await releaseDeposit(before, 'the owner declined the request')
    if (before.couponCode) await couponsRepo.release(before.couponCode)
    const declined = (await bookingsRepo.find(code))!
    await announce('booking.declined', declined, { reason: reason || '' })
    return toBooking(declined, todayISO())
  },

  /** Admins can cancel any upcoming booking, request or checkout; the guest gets everything back. */
  async cancelByAdmin(admin: Me, code: string) {
    const today = todayISO()
    const before = await bookingsRepo.transition(code, ['AwaitingPayment', 'Requested', 'Confirmed'], (b) => b.checkOut <= today ? null : ({
      status: 'Cancelled', cancelledAt: nowISO(), paymentStatus: returnedStatus(b), refundedMinor: b.paymentStatus === 'paid' ? b.totalMinor : 0, ...split(b, 0),
    }))
    if (!before) throw new AppError(400, 'Only upcoming or current bookings can be cancelled.')
    await refund(before, before.totalMinor)
    await releaseDeposit(before, 'the booking was cancelled by our team')
    await auditLogRepo.record(admin, 'booking.cancel', 'booking', code, { refundMinor: before.paymentStatus === 'paid' ? before.totalMinor : 0 })
  },

  /** Retries a refund Razorpay refused earlier. */
  async retryRefund(admin: Me, code: string) {
    const b = await bookingsRepo.find(code)
    if (!b?.refundPendingMinor) throw new AppError(400, 'This booking has no refund waiting.')
    const amount = b.refundPendingMinor
    await bookingsRepo.setFields(code, { refundPendingMinor: 0 })
    await refund(b, amount)
    await auditLogRepo.record(admin, 'payment.refund_retry', 'booking', code, { amountMinor: amount })
  },

  /** Ends one lapsed checkout or request. */
  async expire(b: BookingDoc) {
    const before = await bookingsRepo.transition(b.code, ['AwaitingPayment', 'Requested'], (cur) => cur.expiresAt && cur.expiresAt < nowISO() ? ({
      status: 'Expired', decidedAt: nowISO(), ...split(cur, 0),
      ...(cur.status === 'Requested' ? { paymentStatus: returnedStatus(cur), refundedMinor: cur.paymentStatus === 'paid' ? cur.totalMinor : 0 } : {}),
    }) : null)
    if (before?.status === 'Requested') {
      await refund(before, before.totalMinor)
      await releaseDeposit(before, 'the request was never answered')
    }
    if (before?.couponCode) await couponsRepo.release(before.couponCode)
    // A request that lapsed reads to the guest the same as a decline: nobody took it, nothing charged.
    if (before?.status === 'Requested') {
      await announce('booking.declined', (await bookingsRepo.find(b.code))!, { reason: '' })
    }
    return !!before
  },

  /**
   * The messages that depend on a date rather than on someone doing something: a reminder the day
   * before check-in, and a review invitation the day after check-out. Run once a day from the cron
   * route. Each booking is marked so a second run that day can't send it twice.
   */
  async sendDailyMessages() {
    const today = todayISO()
    const tomorrow = addDays(today, 1)
    const yesterday = addDays(today, -1)
    let reminders = 0
    let invites = 0

    for (const b of await bookingsRepo.startingOn(tomorrow)) {
      if (b.status !== 'Confirmed' || b.remindedAt) continue
      await announce('booking.reminder', b)
      await bookingsRepo.setFields(b.code, { remindedAt: nowISO() })
      reminders++
    }

    // One lookup per client rather than per booking: a busy owner's whole day costs one read.
    const brands = new Map<number, string | null>()
    const brandUrl = async (hostId: number) => {
      if (!brands.has(hostId)) brands.set(hostId, (await clientSiteService.brandOf(hostId))?.url ?? null)
      return brands.get(hostId)!
    }

    for (const b of await bookingsRepo.endingOn(yesterday)) {
      if (b.status !== 'Confirmed' || b.reviewed || b.reviewInvitedAt) continue
      await announce('review.invite', b, { link: reviewInviteLink(await brandUrl(b.hostId), b.property.slug) })
      await bookingsRepo.setFields(b.code, { reviewInvitedAt: nowISO() })
      invites++
    }
    return { reminders, invites }
  },

  /** Expires every lapsed checkout and request. Runs from the cron route and, at most once a minute, on reads. */
  async expireStale() {
    let expired = 0
    for (const b of await bookingsRepo.stale(nowISO())) if (await this.expire(b)) expired++
    return expired
  },

  async sweepSoon() {
    if (Date.now() - lastSweep < 60_000) return
    lastSweep = Date.now()
    await this.expireStale().catch((err) => console.error('[bookings] expiry sweep failed', err))
  },

  /** True when this guest has a confirmed, paid booking here, which is what unlocks the owner's details. */
  async hasPaidBooking(propertyId: number, guestId: number) {
    const today = todayISO()
    return (await bookingsRepo.forProperty(propertyId))
      .some((b) => b.guestId === guestId && bookingUnlocked({ status: b.status === 'Confirmed' && b.checkOut <= today ? 'Completed' : b.status, paymentStatus: b.paymentStatus }))
  },

  /** The guest's latest finished, unreviewed stay at a listing, if any. */
  async reviewableCode(propertyId: number, guestId: number) {
    const today = todayISO()
    const rows = (await bookingsRepo.forProperty(propertyId))
      .filter((b) => b.guestId === guestId && b.status === 'Confirmed' && b.checkOut <= today && !b.reviewed)
      .sort((a, b) => b.checkOut.localeCompare(a.checkOut))
    return rows[0]?.code ?? null
  },
}

export { keptMinor }
export const parsePaymentConfirmation = (b: Record<string, unknown>) => ({
  orderId: str(b.razorpay_order_id), paymentId: str(b.razorpay_payment_id), signature: str(b.razorpay_signature),
})
/** For tests: lets the next read run the expiry sweep immediately. */
export const resetSweepTimer = () => {
  lastSweep = 0
}
