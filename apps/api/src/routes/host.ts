import { Hono } from 'hono'
import { todayISO } from '@meridian/shared'
import { amenitiesRepo, depositOf, promotionsRepo, propertiesRepo } from '../repositories'
import { bookingService } from '../services/bookings'
import { promotionService } from '../services/promotions'
import { listingService, parseListing } from '../services/listings'
import { geocodeService } from '../services/geocode'
import { payoutService } from '../services/payouts'
import { depositService } from '../services/deposits'
import { body, currentUid, currentUser, requireUser, type AppEnv } from '../http/auth'
import { str } from '../http/validate'
import { rateLimit } from '../http/rateLimit'
import { clientSiteService } from '../services/clientSites'
import { hostDashboard } from '../services/host'
import { invoiceService } from '../services/invoices'
import { subscriptionService } from '../services/subscriptions'
import { calendarSyncService } from '../services/calendarSync'
import { reviewService } from '../services/reviews'

// Anyone signed in can host: creating a first listing turns a guest into a host.
export const hostRoutes = new Hono<AppEnv>()
hostRoutes.use('/host/*', requireUser)

const id = (c: { req: { param: (k: string) => string } }, key = 'id') => Number(c.req.param(key))

hostRoutes.get('/amenities', async (c) => c.json({ amenities: await amenitiesRepo.list() }))

// Address search for the listing map. Signed in and rate limited, because we call OpenStreetMap for it.
hostRoutes.get('/host/places', requireUser, rateLimit('geocode', 120), async (c) =>
  c.json({ places: await geocodeService.search(str(c.req.query('q')), str(c.req.query('country')) || 'in') }))

hostRoutes.get('/host/places/at', requireUser, rateLimit('geocode', 120), async (c) =>
  c.json({ place: await geocodeService.reverse(Number(c.req.query('lat')), Number(c.req.query('lng'))) }))

/** The plans a host can buy, with the slots still free over the dates they are looking at. */
hostRoutes.get('/host/promotion-plans', async (c) =>
  c.json({ plans: await promotionService.plansFor(str(c.req.query('startDate')), Number(c.req.query('days')) || 7) }))

// ─── Payouts ─────────────────────────────────────────────────────────────────
hostRoutes.get('/host/payouts', async (c) => {
  const me = currentUser(c)
  const [account, summary, history] = await Promise.all([
    payoutService.view(me.id), payoutService.summary(me.id), payoutService.history(me.id),
  ])
  return c.json({ account, summary, payouts: history })
})

hostRoutes.put('/host/payout-account', async (c) => {
  const b = await body(c)
  return c.json({ account: await payoutService.saveAccount(currentUser(c), {
    holder: str(b.holder), accountNumber: str(b.accountNumber), ifsc: str(b.ifsc),
    bankName: str(b.bankName), upiId: str(b.upiId), pan: str(b.pan),
  }) })
})

hostRoutes.get('/host/stats', async (c) => {
  await bookingService.sweepSoon()
  return c.json(await hostDashboard.stats(currentUser(c)))
})
hostRoutes.get('/host/listings', async (c) =>
  c.json({ listings: await propertiesRepo.listForHost(currentUser(c).id, await promotionsRepo.livePropertyIds(todayISO())) }))
hostRoutes.get('/host/listings/:id', async (c) => c.json({ listing: await listingService.getForEditing(currentUser(c), id(c)) }))
hostRoutes.get('/host/bookings', async (c) => c.json({ bookings: await bookingService.listForHost(currentUser(c)) }))
hostRoutes.post('/host/bookings/:code/accept', async (c) => c.json({ booking: await bookingService.accept(currentUser(c), c.req.param('code')) }))
hostRoutes.post('/host/bookings/:code/decline', async (c) =>
  c.json({ booking: await bookingService.decline(currentUser(c), c.req.param('code'), str((await body(c)).reason)) }))

// ── Promotions ───────────────────────────────────────────────────────────────
hostRoutes.get('/host/promotions', async (c) => c.json({ campaigns: await promotionService.forHost(currentUser(c)), settings: await promotionService.settings() }))
hostRoutes.post('/host/promotions', async (c) => c.json(await promotionService.create(currentUser(c), promotionService.parse(await body(c))), 201))
hostRoutes.post('/host/promotions/:id/pay', async (c) => {
  const b = await body(c)
  const campaign = await promotionService.confirmPayment(currentUser(c), id(c), {
    orderId: str(b.razorpay_order_id), paymentId: str(b.razorpay_payment_id), signature: str(b.razorpay_signature),
  })
  return c.json({ campaign })
})
hostRoutes.post('/host/promotions/:id/cancel', async (c) => c.json({ campaign: await promotionService.cancel(currentUser(c), id(c)) }))

hostRoutes.post('/host/listings', async (c) => c.json({ id: await listingService.create(currentUser(c), currentUid(c), parseListing(await body(c))) }, 201))

hostRoutes.put('/host/listings/:id', async (c) => {
  await listingService.update(currentUser(c), id(c), parseListing(await body(c)))
  return c.body(null, 204)
})

hostRoutes.post('/host/listings/:id/pause', async (c) => {
  await listingService.pause(currentUser(c), id(c))
  return c.body(null, 204)
})

hostRoutes.post('/host/listings/:id/relist', async (c) => {
  await listingService.relist(currentUser(c), id(c))
  return c.body(null, 204)
})

hostRoutes.get('/host/listings/:id/calendar', async (c) => c.json(await listingService.calendar(currentUser(c), id(c))))

hostRoutes.post('/host/listings/:id/blocks', async (c) => {
  const b = await body(c)
  await listingService.addBlock(currentUser(c), id(c), { checkIn: str(b.checkIn), checkOut: str(b.checkOut), note: str(b.note) })
  return c.body(null, 201)
})

hostRoutes.delete('/host/listings/:id/blocks/:blockId', async (c) => {
  await listingService.removeBlock(currentUser(c), id(c), id(c, 'blockId'))
  return c.body(null, 204)
})

// ─── The client's own website ────────────────────────────────────────────────
hostRoutes.get('/host/website', async (c) => {
  const host = currentUser(c)
  return c.json({
    site: await clientSiteService.mine(host),
    baseDomain: clientSiteService.baseDomain(),
    dns: clientSiteService.dnsTarget(),
    stays: await clientSiteService.staysForPicker(host.id),
    entitlements: await subscriptionService.entitlementsOf(host.id),
  })
})
hostRoutes.put('/host/website', async (c) => c.json({ site: await clientSiteService.save(currentUser(c), await body(c)) }))
hostRoutes.post('/host/website/submit', async (c) => c.json({ site: await clientSiteService.submit(currentUser(c)) }))
hostRoutes.put('/host/website/design', async (c) => c.json({ site: await clientSiteService.saveDesign(currentUser(c), await body(c)) }))
hostRoutes.post('/host/website/design/reset', async (c) => c.json({ site: await clientSiteService.resetDesign(currentUser(c)) }))
hostRoutes.post('/host/website/domain/check', async (c) => c.json(await clientSiteService.checkDomain(currentUser(c).id)))
hostRoutes.put('/host/website/domain', async (c) =>
  c.json({ site: await clientSiteService.setDomain(currentUser(c), str((await body(c)).domain)) }))

// ─── The client's subscription ───────────────────────────────────────────────
hostRoutes.get('/host/subscription', async (c) => c.json(await subscriptionService.mine(currentUser(c))))
hostRoutes.post('/host/subscription/checkout', async (c) =>
  c.json(await subscriptionService.startCheckout(currentUser(c), str((await body(c)).planId))))
hostRoutes.post('/host/subscription/confirm', async (c) =>
  c.json({ subscription: await subscriptionService.confirm(currentUser(c), await body(c)) }))

// ─── Keeping dates in step with the other platforms ──────────────────────────
hostRoutes.get('/host/calendar-sync', async (c) => c.json({ stays: await calendarSyncService.forHost(currentUser(c)) }))
hostRoutes.post('/host/calendar-sync', async (c) => c.json({ feed: await calendarSyncService.add(currentUser(c), await body(c)) }))
hostRoutes.post('/host/calendar-sync/:id/sync', async (c) => c.json({ feed: await calendarSyncService.syncOne(currentUser(c), c.req.param('id')) }))
hostRoutes.delete('/host/calendar-sync/:id', async (c) => {
  await calendarSyncService.remove(currentUser(c), c.req.param('id'))
  return new Response(null, { status: 204 })
})

// ─── The client's own tax registration and invoices ──────────────────────────
hostRoutes.get('/host/invoices', async (c) => c.json(await invoiceService.forHost(currentUser(c).id)))
hostRoutes.put('/host/gst', async (c) => c.json({ registration: await invoiceService.saveHostGst(currentUser(c), await body(c)) }))

// ─── What guests said, and what the owner says back ──────────────────────────
hostRoutes.get('/host/reviews', async (c) => c.json({ reviews: await reviewService.mine(currentUser(c)) }))
hostRoutes.put('/host/reviews/:id/reply', rateLimit('review-reply', 60), async (c) => {
  await reviewService.reply(currentUser(c), id(c), str((await body(c)).reply))
  return c.json({ reviews: await reviewService.mine(currentUser(c)) })
})

// ─── Damage deposits: claiming against what the platform is holding ──────────
hostRoutes.post('/host/bookings/:code/deposit-claim', rateLimit('deposit-claim', 20), async (c) => {
  const b = await depositService.claim(currentUser(c), c.req.param('code'), (await body(c)) as never)
  return c.json({ deposit: depositOf(b!) })
})
