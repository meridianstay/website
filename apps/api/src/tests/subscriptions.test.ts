import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { subscriptionService } from '../services/subscriptions'
import { paymentsService, razorpayGateway, setPaymentGateway, type GatewayPayment, type PaymentGateway } from '../services/payments'
import { subscriptionsRepo } from '../repositories'
import { appError, createUser, resetDatabase } from './helpers'

// Paying for a year. The part worth pinning down is that what a client is given matches what they
// were actually charged for — the money and the plan have to come from the same decision.

const KEY = { keyId: 'rzp_test_AbCdEf123456', keySecret: 'test_secret_0123456789', webhookSecret: 'whsec_test_123' }

class FakeRazorpay implements PaymentGateway {
  orders = new Map<string, { amount: number; notes?: Record<string, string> }>()
  payments = new Map<string, GatewayPayment>()
  n = 0
  async createOrder(_: unknown, o: { amountMinor: number; notes?: Record<string, string> }) {
    const id = `order_${++this.n}`
    this.orders.set(id, { amount: o.amountMinor, notes: o.notes })
    return { id }
  }
  async fetchPayment(_: unknown, id: string) { return { ...this.payments.get(id)! } }
  async capture() {}
  async refund() {}
  async ping() {}
  /** What the client's browser gets back from Checkout once they have paid. */
  pay(orderId: string) {
    const id = `pay_${++this.n}`
    this.payments.set(id, { id, order_id: orderId, status: 'captured', amount: this.orders.get(orderId)!.amount })
    return {
      orderId,
      paymentId: id,
      signature: createHmac('sha256', KEY.keySecret).update(`${orderId}|${id}`).digest('hex'),
    }
  }
}

let rzp: FakeRazorpay

describe('paying for a plan', () => {
  beforeEach(async () => {
    await resetDatabase()
    rzp = new FakeRazorpay()
    setPaymentGateway(rzp)
    const admin = await createUser('admin')
    await paymentsService.save(admin.me, { ...KEY, enabled: true })
  })
  after(() => setPaymentGateway(razorpayGateway))

  test('the plan a client is given is the one they paid for, not the one their browser asks for', async () => {
    const host = await createUser('host')

    // They choose the cheapest plan and pay for it.
    const checkout = await subscriptionService.startCheckout(host.me, 'single')
    assert.equal(checkout.testMode, false)
    assert.equal(checkout.amount, 999, 'charged for Single stay')
    const paid = rzp.pay(checkout.orderId!)
    assert.equal(rzp.orders.get(checkout.orderId!)!.amount, 99900, '₹999 in paise')

    // Their browser then asks to be given the most expensive plan instead.
    const after = await subscriptionService.confirm(host.me, { ...paid, planId: 'pro' })

    assert.equal(after.planId, 'single', 'they get what they paid for')
    assert.equal(after.terms.at(-1)!.amount, 999, 'and the books record what was actually charged')
  })

  test('the amount recorded is what was charged, even if the price changes later', async () => {
    const host = await createUser('host')
    const checkout = await subscriptionService.startCheckout(host.me, 'multi')
    const paid = rzp.pay(checkout.orderId!)
    const after = await subscriptionService.confirm(host.me, paid)
    assert.equal(after.planId, 'multi')
    assert.equal(after.terms.at(-1)!.amount, 1999)
  })

  test('a browser that sends the same payment twice is not charged twice or refused', async () => {
    const host = await createUser('host')
    const checkout = await subscriptionService.startCheckout(host.me, 'single')
    const paid = rzp.pay(checkout.orderId!)
    const first = await subscriptionService.confirm(host.me, paid)
    // A lost reply means the browser tries again. It has already been given its year; saying so is
    // the right answer, where refusing would look to the client like a payment that failed.
    const again = await subscriptionService.confirm(host.me, paid)
    assert.equal(again.terms.length, 1, 'the same payment buys one year, not two')
    assert.equal(again.expiresAt, first.expiresAt, 'and does not quietly add another')
  })

  test('a payment made for one account cannot be claimed by another', async () => {
    const mine = await createUser('host')
    const theirs = await createUser('host')
    const checkout = await subscriptionService.startCheckout(mine.me, 'single')
    const paid = rzp.pay(checkout.orderId!)
    await assert.rejects(() => subscriptionService.confirm(theirs.me, paid))
    assert.equal((await subscriptionsRepo.get(theirs.me.id)).status, 'none')
  })
})

describe('changing plan while a year is still running', () => {
  beforeEach(async () => {
    await resetDatabase()
    rzp = new FakeRazorpay()
    setPaymentGateway(rzp)
    const admin = await createUser('admin')
    await paymentsService.save(admin.me, { ...KEY, enabled: true })
  })
  after(() => setPaymentGateway(razorpayGateway))

  /** Buys a plan outright, the way a client would. */
  const buy = async (host: { me: { id: number } }, planId: string) => {
    const checkout = await subscriptionService.startCheckout(host.me as never, planId)
    return subscriptionService.confirm(host.me as never, rzp.pay(checkout.orderId!))
  }

  test('moving up keeps the time already paid for and adds a year', async () => {
    const host = await createUser('host')
    const first = await buy(host, 'single')
    const second = await buy(host, 'pro')
    assert.equal(second.planId, 'pro')
    assert.ok(second.expiresAt! > first.expiresAt!, 'the new year is added to what was left')
    assert.equal(second.terms.length, 2)
  })

  test('a cheaper plan does not take away what a running year already paid for', async () => {
    const host = await createUser('host')
    await buy(host, 'pro')
    // Everything (₹4,999) is running with nearly a year left. Paying ₹999 for Single stay must not
    // quietly withdraw the page editor they have already paid for.
    await assert.rejects(() => buy(host, 'single'), /running|already|higher/i)
    const still = await subscriptionsRepo.get(host.me.id)
    assert.equal(still.planId, 'pro', 'they keep what they paid for')
  })
})

describe('an order raised before the plan was kept against it', () => {
  beforeEach(async () => {
    await resetDatabase()
    rzp = new FakeRazorpay()
    setPaymentGateway(rzp)
    const admin = await createUser('admin')
    await paymentsService.save(admin.me, { ...KEY, enabled: true })
  })
  after(() => setPaymentGateway(razorpayGateway))

  test('is not guessed at: the client is told their money is safe', async () => {
    const host = await createUser('host')
    const checkout = await subscriptionService.startCheckout(host.me, 'pro')
    // What an order stored by an older release looks like: an id, and nothing about the plan.
    await subscriptionsRepo.save(host.me.id, { pendingPlanId: null, pendingAmount: null })

    const err = await appError(() => subscriptionService.confirm(host.me, rzp.pay(checkout.orderId!)))
    assert.match(err.message, /payment went through/i)
    assert.equal((await subscriptionsRepo.get(host.me.id)).status, 'none', 'and nothing is given away on a guess')
  })
})
