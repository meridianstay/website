import { Hono } from 'hono'
import type { VisitBeacon } from '@meridian/shared'
import { analyticsService } from '../services/analytics'
import { body, currentUser, requireRole, type AppEnv } from '../http/auth'
import { rateLimit } from '../http/rateLimit'

// The beacon a page sends, and the two reports the panels draw.

export const analyticsRoutes = new Hono<AppEnv>()

/**
 * One page view. Open to anyone, because every visitor is anonymous — that is the point of it.
 * It always answers 204 and never explains itself: a page should not be able to learn from the
 * reply whether counting is on, nor should a blocked beacon ever show a visitor an error.
 */
analyticsRoutes.post('/analytics/collect', rateLimit('analytics', 600), async (c) => {
  try {
    const b = await body(c)
    const beacon: VisitBeacon = {
      path: String(b.path ?? '/'),
      referrer: typeof b.referrer === 'string' ? b.referrer.slice(0, 500) : '',
      width: Number(b.width) || undefined,
      first: b.first === true,
      propertyId: Number(b.propertyId) || undefined,
      lang: typeof b.lang === 'string' ? b.lang.slice(0, 12) : undefined,
    }
    await analyticsService.collect(beacon, c.req.header('origin') ?? c.req.header('referer') ?? '')
  } catch {
    // Counting must never be the reason a page misbehaves.
  }
  return c.body(null, 204)
})

const days = (c: { req: { query: (k: string) => string | undefined } }) => Number(c.req.query('days') ?? 30)

/** A client's own numbers. Scoped to them by their session, never by anything they can send. */
analyticsRoutes.get('/host/analytics', requireRole('host', 'admin'), async (c) =>
  c.json(await analyticsService.forHost(currentUser(c), days(c))))

/** The control centre's, across the marketplace and every client. */
analyticsRoutes.get('/admin/analytics', requireRole('admin'), async (c) =>
  c.json(await analyticsService.forAdmin(days(c))))
