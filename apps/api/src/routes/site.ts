import { Hono } from 'hono'
import { contentRepo, statsRepo } from '../repositories'
import { paymentConfigRepo } from '../repositories/paymentConfig'
import { homepageService } from '../services/homepage'
import type { AppEnv } from '../http/auth'
import { notFound } from '../http/errors'
import { str } from '../http/validate'
import { body } from '../http/auth'
import { AppError } from '../http/errors'
import { campaignService } from '../services/campaigns'
import { clientSiteService } from '../services/clientSites'
import { calendarSyncService } from '../services/calendarSync'
import { pushService } from '../services/push'
import { beforeLaunch, publicSettings, translateDeep } from '@meridian/shared'
import { demoDataPresent } from '../store/demoData'

// Public website content edited in the control center. Everything here is served in the language
// the visitor asked for (`?lang=mr`), with anything not yet translated left in its original wording.
export const siteRoutes = new Hono<AppEnv>()

const wanted = (c: { req: { query: (k: string) => string | undefined } }) => str(c.req.query('lang'))

siteRoutes.get('/site', async (c) => {
  const [settings, payments, words] = await Promise.all([contentRepo.settings(), paymentConfigRepo.get(), contentRepo.translations(wanted(c))])
  const translated = translateDeep(publicSettings(settings), words)
  /*
   * A site that is about to open itself by date, while the seed's listings are still sitting on it,
   * stays shut instead. A visitor shown fifteen invented farmstays can try to book one, and would be
   * right to never come back; opening a day late, with the control centre saying plainly why, is the
   * lesser fault. The query only runs in that one window — an open site has no countdown to lift and
   * a held one is already shut — so it costs nothing in ordinary traffic.
   */
  const openingByDate = settings.launch.enabled && !beforeLaunch(settings.launch)
  const demoHold = openingByDate ? await demoDataPresent() : false
  return c.json({ ...translated, demoHold, paymentsOnline: !!(payments?.enabled && payments.keyId && payments.keySecretEnc) })
})

siteRoutes.get('/home', async (c) => {
  const [home, words] = await Promise.all([homepageService.forWebsite(), contentRepo.translations(wanted(c))])
  return c.json(translateDeep(home, words))
})

siteRoutes.get('/about', async (c) => {
  const [page, stats, words] = await Promise.all([contentRepo.about(), statsRepo.forAbout(), contentRepo.translations(wanted(c))])
  return c.json({ page: translateDeep(page, words), stats })
})

/**
 * A stay's dates, for the other platforms to read. The long token in the address is what makes it
 * private; it holds dates and nothing else — no guest, no price, no booking code.
 */
siteRoutes.get('/ical/:token', async (c) => {
  const token = c.req.param('token').replace(/\.ics$/i, '')
  const body = await calendarSyncService.publish(token)
  return c.body(body, 200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="bookyourgetaway-stay.ics"',
    // Other platforms poll this; a few minutes of cache spares us their retries.
    'Cache-Control': 'public, max-age=300',
  })
})

/**
 * Which client's website this is, if any. The browser asks with the address it is on; a `slug` is
 * accepted too, so a client can see their page at /c/<name> before their domain is set up.
 */
siteRoutes.get('/client-site', async (c) => {
  const slug = str(c.req.query('slug'))
  const hostname = str(c.req.query('host')) || c.req.header('host') || ''
  const site = slug ? await clientSiteService.forSlug(slug) : await clientSiteService.forAddress(hostname)
  return c.json({ site, baseDomain: clientSiteService.baseDomain() })
})

/** The one popup this visitor should see, if any. */
siteRoutes.get('/campaigns/popup', async (c) => {
  const user = c.get('user')
  const page = str(c.req.query('page'))
  return c.json({
    popup: await campaignService.popupFor({
      role: user?.role ?? null,
      installed: c.req.query('installed') === '1',
      hasStayed: user ? await campaignService.hasStayed(user.id) : false,
      page: page === 'home' || page === 'stays' ? page : 'other',
      place: str(c.req.query('place')) || null,
    }),
  })
})

/** Counting a view, a click or a dismissal. Never fails the page. */
siteRoutes.post('/campaigns/:id/:event', async (c) => {
  const event = c.req.param('event')
  if (event === 'shown' || event === 'clicked' || event === 'dismissed') {
    await campaignService.count(Number(c.req.param('id')), event)
  }
  return c.body(null, 204)
})

/** The application key a browser needs before it can subscribe. */
siteRoutes.get('/push/key', async (c) => c.json({ publicKey: await pushService.publicKey() }))

siteRoutes.post('/push/subscribe', async (c) => {
  const b = await body(c)
  const user = c.get('user')
  const sub = (b.subscription ?? {}) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  if (!sub.endpoint || !sub.keys?.p256dh || !sub.keys.auth) throw new AppError(400, 'That subscription is incomplete.')
  await pushService.subscribe({
    endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth,
    userId: user?.id ?? null, role: user?.role ?? null,
    installed: b.installed === true, language: str(b.language) || 'en',
  })
  return c.body(null, 204)
})

siteRoutes.post('/push/unsubscribe', async (c) => {
  await pushService.unsubscribe(str((await body(c)).endpoint))
  return c.body(null, 204)
})

siteRoutes.get('/pages', async (c) => c.json({ pages: await contentRepo.publishedPageTitles() }))

siteRoutes.get('/pages/:slug', async (c) => {
  const page = await contentRepo.publishedPage(c.req.param('slug'))
  if (!page) throw notFound('page')
  return c.json({ page: translateDeep(page, await contentRepo.translations(wanted(c))) })
})
