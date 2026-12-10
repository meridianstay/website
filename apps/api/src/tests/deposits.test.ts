import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  DEPOSIT_CLAIM_HOURS, defaultDepositSettings, depositClaimOpen, depositDeadline, depositDue,
  depositRemainder, depositWindowLeft, chargeWithDeposit,
} from '@meridian/shared'
import { bookingService } from '../services/bookings'
import { depositService } from '../services/deposits'
import { paymentsService, razorpayGateway, setPaymentGateway, type GatewayPayment, type PaymentGateway } from '../services/payments'
import { runJob } from '../services/jobs'
import { bookingsRepo, contentRepo, depositOf } from '../repositories'
import { appError, createLiveListing, createUser, day, resetDatabase } from './helpers'

// A damage deposit is the guest's money, held by us rather than by the owner. Everything below
// protects one promise: it comes back unless somebody gives a reason, and it comes back by itself.

const KEY = { keyId: 'rzp_test_AbCdEf123456', keySecret: 'test_secret_0123456789', webhookSecret: 'whsec_test_123' }
const DEPOSIT = 2000

class FakeRazorpay implements PaymentGateway {
  orders = new Map<string, { amount: number; capture: boolean }>()
  payments = new Map<string, GatewayPayment>()
  refunds: { paymentId: string; amount: number }[] = []
  n = 0
  async createOrder(_: unknown, o: { amountMinor: number; capture: boolean }) {
    const id = `order_${++this.n}`
    this.orders.set(id, { amount: o.amountMinor, capture: o.capture })
    return { id }
  }
  async fetchPayment(_: unknown, id: string) {
    const p = this.payments.get(id)
    if (!p) throw new Error('no such payment')
    return { ...p }
  }
  async capture(_: unknown, id: string, amount: number) {
    const p = this.payments.get(id)!
    p.status = 'captured'
    p.amount = amount
  }
  async refund(_: unknown, paymentId: string, amount: number) {
    this.refunds.push({ paymentId, amount })
  }
  async ping() {}
  pay(orderId: string, status: 'authorized' | 'captured' = 'captured') {
    const id = `pay_${++this.n}`
    this.payments.set(id, { id, order_id: orderId, status, amount: this.orders.get(orderId)!.amount })
    return {
      razorpay_order_id: orderId, razorpay_payment_id: id,
      razorpay_signature: createHmac('sha256', KEY.keySecret).update(`${orderId}|${id}`).digest('hex'),
    }
  }
  /** Everything given back to the guest so far, in rupees. */
  get refunded() { return this.refunds.reduce((sum, r) => sum + r.amount, 0) / 100 }
}

let rzp: FakeRazorpay

/** A paid, confirmed booking at a listing that asks for a ₹2,000 deposit. */
async function booked(opts: { deposit?: number; instant?: boolean } = {}) {
  const admin = await createUser('admin')
  await paymentsService.save(admin.me, { ...KEY, enabled: true })
  const host = await createUser('host')
  const guest = await createUser()
  const id = await createLiveListing(host, { price: 1000, securityDeposit: opts.deposit ?? DEPOSIT }, opts.instant === false ? 'self' : 'managed')
  const { booking, payment } = await bookingService.create(guest.me, guest.uid, {
    propertyId: id, checkIn: day(10), checkOut: day(12), guests: 2,
    paymentMethod: 'upi', contactPhone: '+91 98765 43210', contactEmail: 'guest@example.com', specialRequests: '',
  })
  const r = rzp.pay(payment!.orderId)
  await bookingService.confirmPayment(guest.me, booking.code, {
    orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature,
  })
  return { admin, host, guest, id, code: booking.code, stayTotal: booking.total }
}

/** Puts a confirmed booking in the past and opens the owner's claim window, as the nightly job does. */
async function checkOut(code: string, daysAgo = 1) {
  await bookingsRepo.setFields(code, { checkIn: day(-daysAgo - 2), checkOut: day(-daysAgo) })
  await depositService.openWindow((await bookingsRepo.find(code))!)
}

describe('working out a deposit', () => {
  test('the card is charged the stay and the deposit, kept apart', () => {
    const c = chargeWithDeposit(12_400, 2_000)
    assert.equal(c.total, 12_400, 'what the stay cost, which is what carries commission and GST')
    assert.equal(c.deposit, 2_000)
    assert.equal(c.charged, 14_400, 'what actually leaves the guest’s account')
  })

  test('a stay with no deposit changes nothing', () => {
    assert.deepEqual(chargeWithDeposit(12_400, 0), { total: 12_400, deposit: 0, charged: 12_400 })
  })

  test('the window runs from check-out time, not midnight', () => {
    // Check-out at 11:00 IST on the 10th, plus 48 hours, is 11:00 IST on the 12th.
    assert.equal(depositDeadline('2027-03-10', '11:00', 48), new Date('2027-03-12T05:30:00.000Z').toISOString())
    assert.equal(depositDeadline('2027-03-10', '', 48), new Date('2027-03-12T05:30:00.000Z').toISOString(), 'a missing time falls back to 11:00')
  })

  test('the window is open before the deadline and due after it', () => {
    const claimBy = '2027-03-12T05:30:00.000Z'
    const before = new Date('2027-03-11T00:00:00Z')
    const after = new Date('2027-03-13T00:00:00Z')
    assert.equal(depositClaimOpen({ state: 'held', claimBy }, before), true)
    assert.equal(depositDue({ state: 'held', claimBy }, before), false)
    assert.equal(depositClaimOpen({ state: 'held', claimBy }, after), false)
    assert.equal(depositDue({ state: 'held', claimBy }, after), true)
    assert.equal(depositDue({ state: 'settled', claimBy }, after), false, 'already decided, so nothing is due')
    assert.equal(depositDue({ state: 'held', claimBy: null }, after), false, 'the stay has not ended yet')
  })

  test('how long is left is said in words', () => {
    const now = new Date('2027-03-10T00:00:00Z')
    assert.equal(depositWindowLeft('2027-03-12T00:00:00Z', now), '2 days left')
    assert.equal(depositWindowLeft('2027-03-10T06:00:00Z', now), '6 hours left')
    assert.equal(depositWindowLeft('2027-03-10T00:30:00Z', now), 'less than an hour left')
    assert.equal(depositWindowLeft('2027-03-09T00:00:00Z', now), 'closed')
    assert.equal(depositWindowLeft(null, now), '')
  })

  test('the guest gets back whatever the owner was not awarded', () => {
    assert.equal(depositRemainder(2000, 500), 1500)
    assert.equal(depositRemainder(2000, 0), 2000)
    assert.equal(depositRemainder(2000, 2000), 0)
    assert.equal(depositRemainder(2000, 9999), 0, 'an award beyond what is held cannot make the guest owe money')
  })

  test('the default window is the one the settings ship with', () => {
    assert.equal(defaultDepositSettings.claimHours, DEPOSIT_CLAIM_HOURS)
    assert.equal(defaultDepositSettings.enabled, true)
  })
})

describe('holding a deposit', () => {
  beforeEach(async () => {
    await resetDatabase()
    rzp = new FakeRazorpay()
    setPaymentGateway(rzp)
  })
  after(() => setPaymentGateway(razorpayGateway))

  test('the guest is charged the stay plus the deposit, and only the stay is revenue', async () => {
    const { code, stayTotal } = await booked()
    const b = (await bookingsRepo.find(code))!
    assert.equal(b.totalMinor, stayTotal * 100, 'the deposit is not part of the booking total')
    assert.equal(b.depositHeldMinor, DEPOSIT * 100)
    assert.equal(b.depositState, 'held')
    assert.equal([...rzp.orders.values()][0].amount, (stayTotal + DEPOSIT) * 100, 'but the card is charged both')
    // Commission and the owner's payout are worked out on the stay alone.
    assert.equal(b.commissionMinor + b.hostPayoutMinor, b.totalMinor)
  })

  test('with payments switched off nothing is taken: it stays cash at the door', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host, { price: 1000, securityDeposit: DEPOSIT })
    const { booking } = await bookingService.create(guest.me, guest.uid, {
      propertyId: id, checkIn: day(10), checkOut: day(12), guests: 2,
      paymentMethod: 'upi', contactPhone: '+91 98765 43210', contactEmail: 'g@example.com', specialRequests: '',
    })
    const b = (await bookingsRepo.find(booking.code))!
    assert.equal(b.depositHeldMinor, 0)
    assert.equal(depositOf(b).state, 'none')
    assert.equal(b.securityDepositMinor, DEPOSIT * 100, 'the listing still asks for one, and the guest is still told')
  })

  test('switching deposits off stops new ones being taken', async () => {
    await contentRepo.saveSetting('deposits', { ...defaultDepositSettings, enabled: false }, 1)
    const { code } = await booked()
    assert.equal((await bookingsRepo.find(code))!.depositHeldMinor, 0)
  })

  test('a listing cannot hold more than the cap, whatever it asks for', async () => {
    await contentRepo.saveSetting('deposits', { ...defaultDepositSettings, maxAmount: 1500 }, 1)
    const { code } = await booked({ deposit: 5000 })
    assert.equal((await bookingsRepo.find(code))!.depositHeldMinor, 1500 * 100, 'held at the cap, not at what was asked')
  })
})

describe('giving a deposit back', () => {
  beforeEach(async () => {
    await resetDatabase()
    rzp = new FakeRazorpay()
    setPaymentGateway(rzp)
  })
  after(() => setPaymentGateway(razorpayGateway))

  test('nobody claims, so the nightly run gives the whole thing back', async () => {
    const { code } = await booked()
    await checkOut(code, 3)
    const run = await runJob('daily', 'admin')
    assert.match(run.run.summary ?? '', /1 deposit returned/)
    const d = depositOf((await bookingsRepo.find(code))!)
    assert.equal(d.state, 'returned')
    assert.equal(d.returned, DEPOSIT)
    assert.equal(d.awarded, 0)
    assert.equal(rzp.refunded, DEPOSIT, 'and the money really went back')
  })

  test('a deposit still inside its window is left alone', async () => {
    const { code } = await booked()
    await bookingsRepo.setFields(code, { checkIn: day(-3), checkOut: day(-1) })
    await runJob('daily', 'admin')
    const b = (await bookingsRepo.find(code))!
    assert.equal(b.depositState, 'held')
    assert.ok(b.depositClaimBy, 'the window opened the moment the stay ended')
    assert.equal(rzp.refunded, 0, 'but nothing has been given back yet')
  })

  test('cancelling returns the deposit in full, however the stay itself is refunded', async () => {
    const { guest, code } = await booked()
    // Cancelling inside 48 hours of check-in loses the first night, but never the deposit.
    await bookingsRepo.setFields(code, { checkIn: day(1), checkOut: day(3) })
    await bookingService.cancelByGuest(guest.me, code)
    const d = depositOf((await bookingsRepo.find(code))!)
    assert.equal(d.state, 'returned')
    assert.equal(d.returned, DEPOSIT)
    assert.ok(rzp.refunds.some((r) => r.amount === DEPOSIT * 100), 'the deposit is given back as its own refund')
  })
})

describe('claiming against a deposit', () => {
  beforeEach(async () => {
    await resetDatabase()
    rzp = new FakeRazorpay()
    setPaymentGateway(rzp)
  })
  after(() => setPaymentGateway(razorpayGateway))

  test('a claim stops the automatic return and nothing is paid out yet', async () => {
    const { host, code } = await booked()
    await checkOut(code)
    await depositService.claim(host.me, code, { amount: 800, reason: 'The glass coffee table in the living room was cracked right through.' })
    const d = depositOf((await bookingsRepo.find(code))!)
    assert.equal(d.state, 'claimed')
    assert.equal(d.claim!.amount, 800)
    assert.equal(d.awarded, 0, 'a claim is a request, not a payment')
    assert.equal(rzp.refunded, 0)
    // And the nightly run no longer sweeps it back to the guest.
    await runJob('daily', 'admin')
    assert.equal((await bookingsRepo.find(code))!.depositState, 'claimed')
  })

  test('an owner cannot claim more than is held, or before the guest has left', async () => {
    const { host, code } = await booked()
    assert.match(
      (await appError(() => depositService.claim(host.me, code, { amount: 100, reason: 'A long enough reason to pass the length check.' }))).message,
      /checked out/,
    )
    await checkOut(code)
    assert.ok((await appError(() => depositService.claim(host.me, code, { amount: DEPOSIT + 1, reason: 'A long enough reason to pass the length check.' }))).fields.amount)
    assert.ok((await appError(() => depositService.claim(host.me, code, { amount: 100, reason: 'Broke it' }))).fields.reason)
  })

  test('a stranger cannot claim against someone else’s booking', async () => {
    const { code } = await booked()
    await checkOut(code)
    const other = await createUser('host')
    assert.equal((await appError(() => depositService.claim(other.me, code, { amount: 100, reason: 'A long enough reason to pass the length check.' }))).status, 404)
  })

  test('once the window has closed the owner is too late', async () => {
    const { host, code } = await booked()
    await checkOut(code, 5)
    await runJob('daily', 'admin')
    assert.match(
      (await appError(() => depositService.claim(host.me, code, { amount: 100, reason: 'A long enough reason to pass the length check.' }))).message,
      /closed/,
    )
  })

  test('the guest accepting settles it at once: the owner is paid, the rest goes back', async () => {
    const { host, guest, code } = await booked()
    await checkOut(code)
    await depositService.claim(host.me, code, { amount: 800, reason: 'The glass coffee table in the living room was cracked right through.' })
    await bookingService.get(guest.me, code) // the guest reads it before answering
    await depositService.respond(guest.me, code, { accept: true })
    const b = (await bookingsRepo.find(code))!
    const d = depositOf(b)
    assert.equal(d.state, 'settled')
    assert.equal(d.awarded, 800)
    assert.equal(d.returned, DEPOSIT - 800)
    assert.equal(rzp.refunded, DEPOSIT - 800, 'only the part that was not awarded comes back')
    assert.equal(b.depositAwardedMinor, 800 * 100, 'and the owner’s share reaches their payout')
  })

  test('the guest disputing leaves it for our team, and nothing moves', async () => {
    const { host, guest, code } = await booked()
    await checkOut(code)
    await depositService.claim(host.me, code, { amount: 800, reason: 'The glass coffee table in the living room was cracked right through.' })
    await depositService.respond(guest.me, code, { accept: false, reply: 'That table was already cracked when we arrived; I have a photo from check-in.' })
    const d = depositOf((await bookingsRepo.find(code))!)
    assert.equal(d.state, 'claimed', 'still waiting on a decision')
    assert.equal(d.claim!.guestDecision, 'disputed')
    assert.match(d.claim!.guestReply!, /already cracked/)
    assert.equal(rzp.refunded, 0)
    assert.equal((await depositService.disputed()).length, 1, 'and it is in our team’s queue')
  })

  test('a guest can only answer once', async () => {
    const { host, guest, code } = await booked()
    await checkOut(code)
    await depositService.claim(host.me, code, { amount: 800, reason: 'The glass coffee table in the living room was cracked right through.' })
    await depositService.respond(guest.me, code, { accept: false })
    assert.match((await appError(() => depositService.respond(guest.me, code, { accept: true }))).message, /already answered/)
  })

  test('our team decides a disputed claim, and may award nothing at all', async () => {
    const { admin, host, guest, code } = await booked()
    await checkOut(code)
    await depositService.claim(host.me, code, { amount: 1500, reason: 'The glass coffee table in the living room was cracked right through.' })
    await depositService.respond(guest.me, code, { accept: false, reply: 'It was already cracked when we arrived.' })
    await depositService.settle(admin.me, code, 0, 'The guest’s check-in photographs show the crack already there.')
    const d = depositOf((await bookingsRepo.find(code))!)
    assert.equal(d.state, 'settled')
    assert.equal(d.awarded, 0)
    assert.equal(d.returned, DEPOSIT)
    assert.match(d.decision!, /check-in photographs/)
    assert.equal(rzp.refunded, DEPOSIT)
  })

  test('our team cannot award more than is held, and must say why', async () => {
    const { admin, host, code } = await booked()
    await checkOut(code)
    await depositService.claim(host.me, code, { amount: 1500, reason: 'The glass coffee table in the living room was cracked right through.' })
    assert.ok((await appError(() => depositService.settle(admin.me, code, DEPOSIT + 1, 'A long enough reason.'))).fields.awarded)
    assert.ok((await appError(() => depositService.settle(admin.me, code, 500, 'ok'))).fields.note)
  })

  test('a settled deposit cannot be settled again', async () => {
    const { admin, host, guest, code } = await booked()
    await checkOut(code)
    await depositService.claim(host.me, code, { amount: 800, reason: 'The glass coffee table in the living room was cracked right through.' })
    await depositService.respond(guest.me, code, { accept: true })
    assert.match((await appError(() => depositService.settle(admin.me, code, 100, 'Changed my mind about it.'))).message, /no claim waiting/)
  })
})
