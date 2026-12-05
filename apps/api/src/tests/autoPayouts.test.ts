import { after, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, todayISO } from '@meridian/shared'
import { payoutService } from '../services/payouts'
import { paymentsService } from '../services/payments'
import { payoutGateway, razorpayXGateway, setPayoutGateway, type GatewayPayout, type PayoutConfig, type PayoutDestination, type PayoutGateway } from '../services/payoutGateway'
import { payoutsRepo } from '../repositories'
import { appError, createLiveListing, createUser, insertBooking, resetDatabase } from './helpers'

// Sending a client their money without anyone typing it into a banking app. RazorpayX is replaced
// by a fake that queues a transfer and settles it later, which is what the real one does.

const KEY = { keyId: 'rzp_test_AbCdEf123456', keySecret: 'test_secret_0123456789', webhookSecret: 'whsec_test_123' }
const today = todayISO()

class FakeRazorpayX implements PayoutGateway {
  contacts: PayoutDestination[] = []
  payouts = new Map<string, GatewayPayout>()
  sent: { fundAccountId: string; amountMinor: number; mode: string; reference: string }[] = []
  n = 0
  openedFor: string[] = []

  async openAccount(_: PayoutConfig, to: PayoutDestination) {
    this.contacts.push(to)
    this.openedFor.push(to.reference)
    const n = ++this.n
    return { contactId: `cont_${n}`, fundAccountId: `fa_${n}` }
  }
  async send(_: PayoutConfig, a: { fundAccountId: string; amountMinor: number; mode: 'IMPS' | 'NEFT' | 'UPI'; reference: string }) {
    this.sent.push(a)
    const id = `pout_${++this.n}`
    // The real one takes it into a queue and answers before the bank has done anything.
    const payout: GatewayPayout = { id, status: 'processing', utr: null, amount: a.amountMinor }
    this.payouts.set(id, payout)
    return payout
  }
  async fetch(_: PayoutConfig, id: string) { return { ...this.payouts.get(id)! } }
  async ping() {}

  /** What the bank does later. */
  settle(id: string, utr = 'HDFCN00123456') { Object.assign(this.payouts.get(id)!, { status: 'processed', utr }) }
  bounce(id: string, why = 'Account closed') { Object.assign(this.payouts.get(id)!, { status: 'failed', failure_reason: why }) }
}

let rzpx: FakeRazorpayX

/** A client owed money, with somewhere to send it, and a payout raised for them. */
async function owed(method: 'bank' | 'upi' = 'bank') {
  const admin = await createUser('admin')
  const host = await createUser('host')
  const guest = await createUser()
  const id = await createLiveListing(host, { price: 5000 })
  await insertBooking(id, guest, addDays(today, -9), addDays(today, -7))
  await payoutService.saveAccount(host.me, method === 'bank'
    ? { holder: 'Meera Nair', accountNumber: '50100123456789', ifsc: 'HDFC0001234', bankName: 'HDFC' }
    : { holder: 'Meera Nair', upiId: 'meera@okhdfc' })
  const payout = await payoutService.create(admin.me, host.me.id)
  return { admin, host, payout }
}

describe('sending a payout through the bank', () => {
  beforeEach(async () => {
    await resetDatabase()
    rzpx = new FakeRazorpayX()
    setPayoutGateway(rzpx)
    const admin = await createUser('admin')
    await paymentsService.save(admin.me, { ...KEY, enabled: true, payoutAccountNumber: '2323230000000000' })
  })
  after(() => setPayoutGateway(razorpayXGateway))

  test('the money goes to the account the client saved, and the payout waits on the bank', async () => {
    const { admin, payout } = await owed()
    const sent = await payoutService.send(admin.me, payout.id)

    assert.equal(rzpx.sent.length, 1)
    assert.equal(rzpx.sent[0].amountMinor, Math.round(payout.net * 100), 'to the paisa')
    assert.equal(rzpx.sent[0].mode, 'IMPS', 'a bank transfer under ₹2,00,000')
    assert.equal(sent.status, 'Processing', 'it is with the bank, not yet paid')
    assert.ok(sent.gatewayPayoutId, 'and we wrote down which transfer it is')
  })

  test('a UPI account is paid by UPI', async () => {
    const { admin, payout } = await owed('upi')
    await payoutService.send(admin.me, payout.id)
    assert.equal(rzpx.sent[0].mode, 'UPI')
    assert.equal(rzpx.contacts[0].upiId, 'meera@okhdfc')
  })

  test('the client is told, and the reference recorded, once the bank has actually paid', async () => {
    const { admin, payout } = await owed()
    const sent = await payoutService.send(admin.me, payout.id)
    assert.equal(sent.reference, '', 'no reference while it is still queued')

    rzpx.settle(sent.gatewayPayoutId!)
    const moved = await payoutService.reconcile()

    assert.deepEqual({ paid: moved.paid, failed: moved.failed }, { paid: 1, failed: 0 })
    const after = (await payoutsRepo.find(payout.id))!
    assert.equal(after.status, 'Paid')
    assert.equal(after.reference, 'HDFCN00123456', 'the UTR a client can trace')
    assert.ok(after.paidAt)
  })

  test('a transfer the bank sends back is marked failed, with their reason', async () => {
    const { admin, payout } = await owed()
    const sent = await payoutService.send(admin.me, payout.id)
    rzpx.bounce(sent.gatewayPayoutId!, 'Account closed')
    await payoutService.reconcile()

    const after = (await payoutsRepo.find(payout.id))!
    assert.equal(after.status, 'Failed')
    assert.equal(after.failureReason, 'Account closed')
  })

  test('a payout already with the bank is never sent a second time', async () => {
    const { admin, payout } = await owed()
    await payoutService.send(admin.me, payout.id)
    const err = await appError(() => payoutService.send(admin.me, payout.id))
    assert.match(err.message, /already with the bank/i)
    assert.equal(rzpx.sent.length, 1, 'the client is not paid twice')
  })

  test('the client’s account at the bank is made once and then reused', async () => {
    const { admin, host, payout } = await owed()
    await payoutService.send(admin.me, payout.id)

    // A second payout, later, for the same client.
    const guest = await createUser()
    const id = await createLiveListing(host, { price: 4000 })
    await insertBooking(id, guest, addDays(today, -6), addDays(today, -4))
    const second = await payoutService.create(admin.me, host.me.id)
    await payoutService.send(admin.me, second.id)

    assert.equal(rzpx.openedFor.length, 1, 'one contact and fund account for the client, not one per payout')
    assert.equal(rzpx.sent.length, 2)
    assert.equal(rzpx.sent[1].fundAccountId, rzpx.sent[0].fundAccountId)
  })

  test('changing where the money should go throws the old account away', async () => {
    const { admin, host, payout } = await owed()
    await payoutService.send(admin.me, payout.id)

    // The client moves bank. The next payout must not go to the old one.
    await payoutService.saveAccount(host.me, { holder: 'Meera Nair', accountNumber: '50100987654321', ifsc: 'ICIC0004321', bankName: 'ICICI' })
    const guest = await createUser()
    const id = await createLiveListing(host, { price: 4000 })
    await insertBooking(id, guest, addDays(today, -6), addDays(today, -4))
    const second = await payoutService.create(admin.me, host.me.id)
    await payoutService.send(admin.me, second.id)

    assert.equal(rzpx.openedFor.length, 2, 'a new account at the bank')
    assert.notEqual(rzpx.sent[1].fundAccountId, rzpx.sent[0].fundAccountId)
    assert.equal(rzpx.contacts[1].accountNumber, '50100987654321')
  })

  test('without a RazorpayX account number, it says so rather than failing obscurely', async () => {
    const admin2 = await createUser('admin')
    await paymentsService.save(admin2.me, { ...KEY, enabled: true, payoutAccountNumber: '' })
    const { admin, payout } = await owed()
    const err = await appError(() => payoutService.send(admin.me, payout.id))
    assert.match(err.message, /not set up|by hand/i)
    assert.equal(rzpx.sent.length, 0)
  })

  test('reconciling with nothing set up does nothing and says nothing happened', async () => {
    const admin2 = await createUser('admin')
    await paymentsService.save(admin2.me, { ...KEY, enabled: true, payoutAccountNumber: '' })
    assert.deepEqual(await payoutService.reconcile(), { checked: 0, paid: 0, failed: 0 })
  })

  test('a payout still waiting is left alone, not reported as paid', async () => {
    const { admin, payout } = await owed()
    await payoutService.send(admin.me, payout.id)
    const moved = await payoutService.reconcile()
    assert.deepEqual({ paid: moved.paid, failed: moved.failed }, { paid: 0, failed: 0 })
    assert.equal((await payoutsRepo.find(payout.id))!.status, 'Processing')
  })

  test('the gateway refusing to answer about one does not stop the others', async () => {
    const first = await owed()
    await payoutService.send(first.admin.me, first.payout.id)
    const bad = (await payoutsRepo.find(first.payout.id))!.gatewayPayoutId!
    rzpx.payouts.delete(bad)

    const second = await owed()
    const sentTwo = await payoutService.send(second.admin.me, second.payout.id)
    rzpx.settle(sentTwo.gatewayPayoutId!)

    const moved = await payoutService.reconcile()
    assert.equal(moved.paid, 1, 'the one the bank answered about still moved on')
  })

  test('a large bank transfer goes by NEFT rather than IMPS', async () => {
    const admin = await createUser('admin')
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host, { price: 150000 })
    await insertBooking(id, guest, addDays(today, -9), addDays(today, -7))
    await payoutService.saveAccount(host.me, { holder: 'Meera Nair', accountNumber: '50100123456789', ifsc: 'HDFC0001234', bankName: 'HDFC' })
    const payout = await payoutService.create(admin.me, host.me.id)
    await payoutService.send(admin.me, payout.id)
    assert.equal(rzpx.sent[0].mode, 'NEFT')
  })
})

describe('the real gateway', () => {
  test('is what is used unless a test replaces it', () => {
    assert.equal(payoutGateway(), razorpayXGateway)
  })
})
