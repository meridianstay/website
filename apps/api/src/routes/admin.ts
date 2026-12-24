import { Hono } from 'hono'
import { todayISO, type ListingStatus, type UserRole } from '@meridian/shared'
import { auditLogRepo, contentRepo, messagesRepo, notificationsRepo, reviewsRepo, statsRepo, usersRepo, withGuest, type MessageStatus } from '../repositories'
import { integrationsService } from '../services/integrations'
import { bookingService } from '../services/bookings'
import { paymentsService } from '../services/payments'
import { homepageService, staysFor } from '../services/homepage'
import { couponService } from '../services/coupons'
import { appearanceService } from '../services/appearance'
import { notifyService } from '../services/notify'
import { payoutService } from '../services/payouts'
import { depositService } from '../services/deposits'
import { campaignService } from '../services/campaigns'
import { pushService } from '../services/push'
import { promotionService } from '../services/promotions'
import { newBlock, type HomeBlock } from '@meridian/shared'
import { demoResetAllowed, resetDemo } from '../store/resetDemo'
import { clearDemoData, demoInventory, isEmpty } from '../store/demoData'
import { adminService } from '../services/admin'
import { contentService } from '../services/content'
import { reviewService } from '../services/reviews'
import { currencyService } from '../services/currency'
import { explorerService } from '../services/explorer'
import { serverService } from '../services/server'
import { runJob } from '../services/jobs'
import { clientSiteService } from '../services/clientSites'
import { subscriptionService } from '../services/subscriptions'
import { invoiceService } from '../services/invoices'
import { body, currentUser, requireRole, type AppEnv } from '../http/auth'
import { AppError } from '../http/errors'
import { str } from '../http/validate'

export const adminRoutes = new Hono<AppEnv>()
adminRoutes.use('/admin/*', requireRole('admin'))

const admin = (c: Parameters<typeof currentUser>[0]) => currentUser(c)
const q = (v: string | undefined) => (v && v.trim() ? v.trim() : null)
const oneOf = <T extends string>(v: string | undefined, allowed: readonly T[]) => (allowed.includes(v as T) ? (v as T) : null)
const done = () => new Response(null, { status: 204 })

adminRoutes.get('/admin/stats', async (c) => {
  await bookingService.sweepSoon()
  return c.json(await statsRepo.forAdmin(todayISO()))
})

// ─── Listings ────────────────────────────────────────────────────────────────
adminRoutes.get('/admin/listings', async (c) =>
  c.json({ listings: await adminService.listListings(oneOf<ListingStatus>(c.req.query('status'), ['Draft', 'Pending', 'Approved', 'Rejected']), q(c.req.query('q'))) }))
adminRoutes.post('/admin/listings/:id/approve', async (c) => (await adminService.approveListing(admin(c), Number(c.req.param('id'))), done()))
adminRoutes.post('/admin/listings/:id/reject', async (c) => (await adminService.rejectListing(admin(c), Number(c.req.param('id')), str((await body(c)).reason)), done()))
adminRoutes.post('/admin/listings/:id/assured', async (c) =>
  (await adminService.setAssured(admin(c), Number(c.req.param('id')), (await body(c)).assured === true), done()))
adminRoutes.post('/admin/listings/:id/management', async (c) =>
  (await adminService.setManagement(admin(c), Number(c.req.param('id')), str((await body(c)).management)), done()))
adminRoutes.post('/admin/listings/:id/feature', async (c) => {
  const rank = (await body(c)).rank
  await adminService.featureListing(admin(c), Number(c.req.param('id')), rank === null ? null : Number(rank))
  return done()
})

// ─── Bookings ────────────────────────────────────────────────────────────────
adminRoutes.get('/admin/bookings', async (c) => {
  await bookingService.sweepSoon()
  return c.json({ bookings: await adminService.listBookings(q(c.req.query('q')), q(c.req.query('status'))) })
})
adminRoutes.get('/admin/bookings/:code', async (c) => c.json(await adminService.bookingDetail(c.req.param('code'))))
adminRoutes.post('/admin/bookings/:code/cancel', async (c) => (await bookingService.cancelByAdmin(admin(c), c.req.param('code')), done()))
adminRoutes.post('/admin/bookings/:code/refund', async (c) => (await bookingService.retryRefund(admin(c), c.req.param('code')), done()))

// ─── Promotions (paid ads) ───────────────────────────────────────────────────
adminRoutes.get('/admin/promotions', async (c) => c.json({ campaigns: await promotionService.listForAdmin(q(c.req.query('status'))) }))
adminRoutes.post('/admin/promotions/:id/approve', async (c) => c.json({ campaign: await promotionService.review(admin(c), Number(c.req.param('id')), true) }))
adminRoutes.post('/admin/promotions/:id/reject', async (c) =>
  c.json({ campaign: await promotionService.review(admin(c), Number(c.req.param('id')), false, str((await body(c)).reason)) }))

// ─── Coupons ─────────────────────────────────────────────────────────────────
adminRoutes.get('/admin/coupons', async (c) => c.json({ coupons: await couponService.list() }))
adminRoutes.post('/admin/coupons', async (c) => c.json({ coupon: await couponService.save(admin(c), await body(c)) }, 201))
adminRoutes.put('/admin/coupons/:code', async (c) => c.json({ coupon: await couponService.save(admin(c), await body(c), c.req.param('code')) }))
adminRoutes.delete('/admin/coupons/:code', async (c) => (await couponService.remove(admin(c), c.req.param('code')), done()))

// ─── Users ───────────────────────────────────────────────────────────────────
adminRoutes.get('/admin/users', async (c) =>
  c.json({ users: await usersRepo.list({ q: q(c.req.query('q')), role: oneOf<UserRole>(c.req.query('role'), ['guest', 'host', 'admin']) }) }))
/** Everything about one person, so nothing has to be hunted across five screens. */
adminRoutes.get('/admin/users/:id', async (c) => c.json(await adminService.userDetail(Number(c.req.param('id')))))
adminRoutes.patch('/admin/users/:id', async (c) => {
  const b = await body(c)
  await adminService.updateUser(admin(c), Number(c.req.param('id')), {
    role: b.role === undefined ? undefined : (str(b.role) as UserRole),
    suspended: typeof b.suspended === 'boolean' ? b.suspended : undefined,
  })
  return done()
})

// ─── Reviews ─────────────────────────────────────────────────────────────────
adminRoutes.get('/admin/reviews', async (c) => c.json({ reviews: await reviewsRepo.listForAdmin(q(c.req.query('q'))) }))
adminRoutes.post('/admin/reviews/:id/hide', async (c) => (await reviewService.setHidden(admin(c), Number(c.req.param('id')), true), done()))
adminRoutes.post('/admin/reviews/:id/restore', async (c) => (await reviewService.setHidden(admin(c), Number(c.req.param('id')), false), done()))

// ─── Messages ────────────────────────────────────────────────────────────────
adminRoutes.get('/admin/messages', async (c) =>
  c.json({ messages: await messagesRepo.list(oneOf<MessageStatus>(c.req.query('status'), ['new', 'read', 'closed'])) }))
adminRoutes.patch('/admin/messages/:id', async (c) => (await adminService.setMessageStatus(admin(c), Number(c.req.param('id')), str((await body(c)).status)), done()))

// ─── Logos, header and footer ────────────────────────────────────────────────
adminRoutes.put('/admin/branding', async (c) => c.json({ branding: await appearanceService.saveBranding(admin(c), await body(c)) }))
adminRoutes.get('/admin/translations', async (c) => c.json({ translations: await contentRepo.translationBook() }))
adminRoutes.put('/admin/translations', async (c) => c.json({ translations: await appearanceService.saveTranslations(admin(c), await body(c)) }))
adminRoutes.put('/admin/languages', async (c) => c.json({ languages: await appearanceService.saveLanguages(admin(c), await body(c)) }))
adminRoutes.put('/admin/theme', async (c) => c.json({ theme: await appearanceService.saveTheme(admin(c), await body(c)) }))
adminRoutes.put('/admin/header', async (c) => c.json({ header: await appearanceService.saveHeader(admin(c), await body(c)) }))
// ─── Campaigns: offers and announcements ────────────────────────────────────
adminRoutes.get('/admin/campaigns', async (c) => c.json({ campaigns: await campaignService.list(), push: await pushService.status() }))
adminRoutes.post('/admin/campaigns', async (c) => c.json({ campaign: await campaignService.create(admin(c), await body(c)) }, 201))
adminRoutes.put('/admin/campaigns/:id', async (c) => c.json({ campaign: await campaignService.update(admin(c), Number(c.req.param('id')), await body(c)) }))
adminRoutes.post('/admin/campaigns/:id/publish', async (c) => c.json({ campaign: await campaignService.publish(admin(c), Number(c.req.param('id'))) }))
adminRoutes.post('/admin/campaigns/:id/stop', async (c) => c.json({ campaign: await campaignService.stop(admin(c), Number(c.req.param('id'))) }))
adminRoutes.delete('/admin/campaigns/:id', async (c) => {
  await campaignService.remove(admin(c), Number(c.req.param('id')))
  return c.body(null, 204)
})

/** Sends a campaign's push right away rather than waiting for the daily run. */
adminRoutes.post('/admin/campaigns/:id/push', async (c) => {
  const campaign = await campaignService.list().then((all) => all.find((x) => x.id === Number(c.req.param('id'))))
  if (!campaign) throw new AppError(404, 'No such campaign.')
  const result = await pushService.sendCampaign(campaign)
  if (!result.skipped) await campaignService.markPushed(campaign.id, result.sent, result.failed)
  return c.json(result)
})

adminRoutes.post('/admin/push/keys', async (c) => c.json(await pushService.createKeys(admin(c))))
adminRoutes.post('/admin/push/test', async (c) => c.json(await pushService.test(admin(c))))

// ─── Payouts ─────────────────────────────────────────────────────────────────
adminRoutes.get('/admin/payouts', async (c) => {
  const [owing, payouts] = await Promise.all([payoutService.owing(), payoutService.all(c.req.query('status') ?? null)])
  return c.json({ ...owing, payouts })
})

adminRoutes.post('/admin/payouts', async (c) =>
  c.json({ payout: await payoutService.create(admin(c), Number((await body(c)).hostId)) }, 201))

adminRoutes.post('/admin/payouts/:id/paid', async (c) => {
  const b = await body(c)
  return c.json({ payout: await payoutService.markPaid(admin(c), Number(c.req.param('id')), str(b.reference), str(b.note)) })
})

/** Sends one through RazorpayX, rather than someone typing it into a banking app. */
adminRoutes.post('/admin/payouts/:id/send', async (c) =>
  c.json({ payout: await payoutService.send(admin(c), Number(c.req.param('id'))) }))

/** Asks the bank what became of the ones already sent. */
adminRoutes.post('/admin/payouts/reconcile', async (c) => c.json(await payoutService.reconcile()))

adminRoutes.post('/admin/payouts/:id/failed', async (c) =>
  c.json({ payout: await payoutService.markFailed(admin(c), Number(c.req.param('id')), str((await body(c)).note)) }))

/** The full bank details, for an admin about to make the transfer. Recorded in the activity log. */
adminRoutes.get('/admin/payouts/account/:hostId', async (c) =>
  c.json({ account: await payoutService.fullAccount(admin(c), Number(c.req.param('hostId'))) }))

// ─── Notifications ───────────────────────────────────────────────────────────
adminRoutes.get('/admin/notifications', async (c) => c.json(await notifyService.view()))
adminRoutes.put('/admin/notifications', async (c) => c.json({ notifications: await notifyService.saveSettings(admin(c), await body(c)) }))

adminRoutes.put('/admin/notifications/credentials', async (c) => {
  const b = await body(c)
  await notifyService.saveCredentials({
    smtpHost: str(b.smtpHost), smtpPort: Number(b.smtpPort) || 587, smtpUser: str(b.smtpUser),
    smtpPass: str(b.smtpPass) || undefined, smtpSecure: b.smtpSecure === true,
    smsKey: str(b.smsKey) || undefined, smsSecret: str(b.smsSecret) || undefined,
  })
  return c.json(await notifyService.view())
})

/** Sends one message to the signed-in admin, so the setup can be checked before going live. */
adminRoutes.post('/admin/notifications/test', async (c) => {
  const me = admin(c)
  const channel = str((await body(c)).channel) === 'sms' ? 'sms' : 'email'
  return c.json(await notifyService.test({ name: me.name, email: me.email, phone: me.phone }, channel))
})

adminRoutes.get('/admin/notifications/log', async (c) =>
  c.json({ entries: await notificationsRepo.recent(c.req.query('event') ?? null, c.req.query('status') ?? null) }))

adminRoutes.put('/admin/bottom-nav', async (c) => c.json({ bottomNav: await appearanceService.saveBottomNav(admin(c), await body(c)) }))
adminRoutes.put('/admin/footer', async (c) => c.json({ footer: await appearanceService.saveFooter(admin(c), await body(c)) }))

// ─── Website content ─────────────────────────────────────────────────────────
adminRoutes.get('/admin/settings', async (c) => c.json(await contentRepo.settings()))
adminRoutes.put('/admin/settings/:key', async (c) => {
  const key = c.req.param('key')
  return c.json({ [key]: await contentService.saveSetting(admin(c), key, await body(c)) })
})
// ─── Guide prices in other currencies ────────────────────────────────────────
adminRoutes.get('/admin/currency', async (c) => c.json({ currency: await currencyService.settings() }))
adminRoutes.put('/admin/currency', async (c) => c.json({ currency: await currencyService.save(admin(c), await body(c)) }))
/** Fetches today's rates now rather than waiting for the nightly run. */
adminRoutes.post('/admin/currency/refresh', async (c) => {
  const result = await currencyService.refresh(admin(c))
  return c.json({ ...result, currency: await currencyService.settings() })
})
adminRoutes.post('/admin/currency/fallback', async (c) => c.json({ currency: await currencyService.useFallback(admin(c)) }))

adminRoutes.get('/admin/homepage', async (c) => c.json({ layout: await homepageService.layout() }))
adminRoutes.put('/admin/homepage', async (c) => c.json({ layout: await homepageService.save(admin(c), await body(c)) }))
/** Which stays a "Stays" section would show, for the editor's preview. */
adminRoutes.post('/admin/homepage/preview', async (c) => {
  const b = (await body(c)) as Partial<HomeBlock>
  const properties = await staysFor({ ...newBlock('stays', 'preview'), ...b, maxPrice: b.maxPrice == null ? null : Number(b.maxPrice), limit: Number(b.limit) || 6 }, true)
  return c.json({ properties })
})
adminRoutes.get('/admin/about', async (c) => c.json({ page: await contentRepo.about(), stats: await statsRepo.forAbout(true) }))
adminRoutes.put('/admin/about', async (c) => c.json({ page: await contentService.saveAbout(admin(c), await body(c)) }))
adminRoutes.get('/admin/pages', async (c) => c.json({ pages: await contentRepo.allPages() }))
adminRoutes.put('/admin/pages/:slug', async (c) => (await contentService.savePage(admin(c), c.req.param('slug'), await body(c)), done()))
adminRoutes.delete('/admin/pages/:slug', async (c) => (await contentService.deletePage(admin(c), c.req.param('slug')), done()))

// ─── Activity log ────────────────────────────────────────────────────────────
adminRoutes.get('/admin/audit', async (c) => c.json({ entries: await auditLogRepo.list() }))

// ─── Settings → Integrations ─────────────────────────────────────────────────
adminRoutes.get('/admin/integrations', async (c) => c.json(await integrationsService.status()))

// ─── Settings → Payments (Razorpay). Secrets are write-only. ─────────────────
const publicBase = (c: { req: { url: string; header: (k: string) => string | undefined } }) => {
  const url = new URL(c.req.url)
  const host = c.req.header('x-forwarded-host') ?? url.host
  const proto = c.req.header('x-forwarded-proto') ?? url.protocol.replace(':', '')
  return `${proto}://${host}`
}
adminRoutes.get('/admin/payments', async (c) => c.json(await paymentsService.view(publicBase(c))))
adminRoutes.put('/admin/payments', async (c) => {
  await paymentsService.save(admin(c), await body(c))
  return c.json(await paymentsService.view(publicBase(c)))
})
adminRoutes.post('/admin/payments/test', async (c) => c.json(await paymentsService.testConnection()))

// ─── Demo data (client previews only) ────────────────────────────────────────
adminRoutes.get('/admin/demo', async (c) => c.json({ resetAllowed: demoResetAllowed(), found: await demoInventory() }))

/**
 * Takes the seed's listings, bookings, reviews and accounts off the site, without putting fresh
 * ones back. Unlike the reset above this is not gated on `SEED_DEMO_DATA`: a site is most likely to
 * need clearing on the day that flag is being turned off, and a switch you cannot reach when you
 * need it is no safeguard. What it can reach is bounded instead — only records belonging to a
 * `demo-` account — so there is nothing of the owner's for it to take by mistake.
 */
adminRoutes.post('/admin/demo/clear', async (c) => {
  const who = admin(c)
  const went = await clearDemoData()
  if (isEmpty(went)) throw new AppError(409, 'There is no demo data on this site.')
  await auditLogRepo.record(who, 'demo.clear', 'settings', 'demo')
  return c.json({ removed: went })
})
adminRoutes.post('/admin/demo/reset', async (c) => {
  if (!demoResetAllowed()) throw new AppError(403, 'Demo reset is only available while SEED_DEMO_DATA is true.')
  const who = admin(c)
  await resetDemo()
  await auditLogRepo.record(who, 'demo.reset', 'settings', 'demo')
  return done()
})

// ─── Database screen ─────────────────────────────────────────────────────────
const rowKey = (raw: string | undefined) => {
  try {
    const key = JSON.parse(raw ?? '')
    if (key && typeof key === 'object' && !Array.isArray(key)) return key as Record<string, unknown>
  } catch {
    // fall through
  }
  throw new AppError(400, 'Missing row key.')
}

// ─── Tax invoices ────────────────────────────────────────────────────────────
adminRoutes.get('/admin/invoices/registrations', async (c) => c.json({ registrations: await invoiceService.hostRegistrations() }))
adminRoutes.post('/admin/invoices/host/:hostId/verify', async (c) =>
  c.json({ registration: await invoiceService.verifyHostGst(Number(c.req.param('hostId')), (await body(c)).verified !== false) }))
adminRoutes.get('/admin/invoices', async (c) =>
  c.json(await invoiceService.register({ financialYear: q(c.req.query('year')) ?? undefined, month: q(c.req.query('month')) ?? undefined })))

// ─── Subscriptions ───────────────────────────────────────────────────────────
adminRoutes.get('/admin/subscriptions', async (c) => c.json(await subscriptionService.list()))
adminRoutes.post('/admin/subscriptions/:hostId/grant', async (c) => {
  const b = await body(c)
  return c.json({ subscription: await subscriptionService.grantByAdmin(admin(c), Number(c.req.param('hostId')), str(b.planId), str(b.note)) })
})
adminRoutes.post('/admin/subscriptions/:hostId/cancel', async (c) =>
  c.json({ subscription: await subscriptionService.cancel(admin(c), Number(c.req.param('hostId'))) }))

// ─── Client websites ─────────────────────────────────────────────────────────
adminRoutes.get('/admin/client-sites', async (c) =>
  c.json({ sites: await clientSiteService.list(), baseDomain: clientSiteService.baseDomain() }))
adminRoutes.post('/admin/client-sites/:hostId/approve', async (c) =>
  c.json({ site: await clientSiteService.approve(admin(c), Number(c.req.param('hostId'))) }))
adminRoutes.post('/admin/client-sites/:hostId/reject', async (c) =>
  c.json({ site: await clientSiteService.reject(admin(c), Number(c.req.param('hostId')), str((await body(c)).reason)) }))
adminRoutes.post('/admin/client-sites/:hostId/unpublish', async (c) =>
  c.json({ site: await clientSiteService.unpublish(admin(c), Number(c.req.param('hostId'))) }))
adminRoutes.post('/admin/client-sites/:hostId/domain/check', async (c) =>
  c.json(await clientSiteService.checkDomain(Number(c.req.param('hostId')))))
adminRoutes.put('/admin/client-sites/:hostId/domain', async (c) => {
  const b = await body(c)
  return c.json({ site: await clientSiteService.setDomainStatus(admin(c), Number(c.req.param('hostId')), str(b.status), str(b.note)) })
})

// ─── Server: what it is running on, what it holds in memory, how big it has grown ────────────
adminRoutes.get('/admin/server', async (c) => c.json({ ...(await serverService.report()), pending: await serverService.pending() }))
adminRoutes.put('/admin/server/settings', async (c) => c.json({ settings: await serverService.saveSettings(admin(c), await body(c)) }))
adminRoutes.post('/admin/server/cache/clear', async (c) => c.json({ cache: await serverService.clearCache(admin(c), str((await body(c)).group) || undefined) }))
adminRoutes.post('/admin/server/storage', async (c) => c.json({ storage: await serverService.measureStorage(admin(c)) }))
adminRoutes.post('/admin/server/housekeeping', async (c) => {
  const done = await serverService.housekeeping(admin(c), str((await body(c)).what) || 'all')
  return c.json({ ...done, pending: await serverService.pending() })
})
/** "Run now" beside a scheduled job, for when the hosting hasn't been set up to call it yet. */
adminRoutes.post('/admin/server/jobs/:name', async (c) => c.json(await runJob(c.req.param('name'), 'admin', admin(c))))

adminRoutes.get('/admin/db/tables', async (c) => c.json({ tables: await explorerService.listTables() }))
adminRoutes.get('/admin/db/tables/:table', async (c) => {
  const p = c.req.query()
  return c.json(await explorerService.browse(c.req.param('table'), {
    page: Number(p.page) || 1, pageSize: Number(p.pageSize) || 25, q: p.q, sort: p.sort, dir: p.dir,
  }))
})
adminRoutes.post('/admin/db/tables/:table/rows', async (c) => c.json({ row: await explorerService.insert(admin(c), c.req.param('table'), await body(c)) }, 201))
adminRoutes.patch('/admin/db/tables/:table/rows', async (c) => {
  const b = await body(c)
  const changes = (b.changes && typeof b.changes === 'object' ? b.changes : {}) as Record<string, unknown>
  return c.json({ row: await explorerService.update(admin(c), c.req.param('table'), rowKey(JSON.stringify(b.key)), changes) })
})
adminRoutes.delete('/admin/db/tables/:table/rows', async (c) => (await explorerService.remove(admin(c), c.req.param('table'), rowKey(c.req.query('key'))), done()))

// ─── Damage deposits our team has to decide ─────────────────────────────────
adminRoutes.get('/admin/deposits', async (c) => {
  const rows = await depositService.disputed()
  return c.json({
    deposits: rows.map((b) => ({
      ...withGuest(b, todayISO()),
      hostName: b.host?.name ?? '',
    })),
  })
})

adminRoutes.post('/admin/deposits/:code/settle', async (c) => {
  const input = (await body(c)) as { awarded?: unknown; note?: string }
  const b = await depositService.settle(currentUser(c), c.req.param('code'), Number(input.awarded), str(input.note))
  return c.json({ booking: withGuest(b!, todayISO()) })
})
