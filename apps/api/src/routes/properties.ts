import { Hono } from 'hono'
import { AD_PLACEMENTS, discountedPrice, isISODate, todayISO, type AdPlacement, type PropertyType } from '@meridian/shared'
import { propertiesRepo, reviewsRepo, toPropertySummary, usersRepo } from '../repositories'
import { bookingService } from '../services/bookings'
import { promotionService } from '../services/promotions'
import { promotionsRepo } from '../repositories'
import { reviewService } from '../services/reviews'
import { PROPERTY_TYPES } from '../services/listings'
import { clientSiteService } from '../services/clientSites'
import { calendarSyncService } from '../services/calendarSync'
import { body, currentUser, requireUser, seesDemo, type AppEnv } from '../http/auth'
import { isDemoOwned } from '../store/demoVisibility'
import { AppError, notFound } from '../http/errors'
import { str } from '../http/validate'

export const propertyRoutes = new Hono<AppEnv>()

const intOrUndefined = (v: string | undefined) => {
  const n = Number(v)
  return v && Number.isFinite(n) ? Math.floor(n) : undefined
}

propertyRoutes.get('/locations', async (c) => c.json({ locations: await propertiesRepo.locations(await seesDemo(c)) }))

propertyRoutes.get('/properties', async (c) => {
  const q = c.req.query()
  const checkIn = isISODate(q.checkIn) ? q.checkIn : undefined
  const properties = await propertiesRepo.search({
    where: str(q.where) || undefined,
    type: PROPERTY_TYPES.includes(q.type as PropertyType) ? (q.type as PropertyType) : undefined,
    guests: intOrUndefined(q.guests),
    minPrice: intOrUndefined(q.minPrice),
    maxPrice: intOrUndefined(q.maxPrice),
    checkIn,
    checkOut: checkIn && isISODate(q.checkOut) && q.checkOut > checkIn ? q.checkOut : undefined,
    sort: q.sort as never,
    featured: q.featured === '1' || q.featured === 'true',
    management: q.management === 'managed' || q.management === 'self' ? q.management : undefined,
    lat: Number.isFinite(Number(q.lat)) && q.lat ? Number(q.lat) : undefined,
    lng: Number.isFinite(Number(q.lng)) && q.lng ? Number(q.lng) : undefined,
    limit: Math.min(intOrUndefined(q.limit) ?? 50, 100),
    demo: await seesDemo(c),
  })
  return c.json({ properties: await clientSiteService.withBrands(properties) })
})

/** Promoted listings for a placement, e.g. /api/promoted?placement=search&where=Kerala. */
propertyRoutes.get('/promoted', async (c) => {
  const placement = c.req.query('placement')
  if (!AD_PLACEMENTS.some((p) => p.value === placement)) throw new AppError(400, 'Unknown placement.')
  const lat = Number(c.req.query('lat'))
  const lng = Number(c.req.query('lng'))
  const properties = await promotionService.promoted(placement as AdPlacement, {
    where: c.req.query('where'), type: c.req.query('type'),
    lat: Number.isFinite(lat) ? lat : undefined,
    lng: Number.isFinite(lng) ? lng : undefined,
    demo: await seesDemo(c),
  })
  return c.json({ properties })
})

/** Counts a click on a promoted listing. */
propertyRoutes.post('/promoted/:id/click', async (c) => {
  await promotionService.click(Number(c.req.param('id')))
  return c.body(null, 204)
})

propertyRoutes.get('/destinations', async (c) => c.json({ destinations: await propertiesRepo.destinations(await seesDemo(c)) }))

propertyRoutes.get('/properties/:slug', async (c) => {
  const user = c.get('user')
  const p = await propertiesRepo.findBySlug(c.req.param('slug'))
  // Hosts and admins can preview listings that aren't live yet.
  const canPreview = user && (user.role === 'admin' || user.id === p?.hostId)
  if (!p || (p.status !== 'Approved' && !canPreview)) throw notFound('stay')
  // One of the seed's stays, to somebody who is not here to see the demo: as far as they are
  // concerned this address holds nothing, which is the same answer search gave them.
  if (p.hostId !== user?.id && (await isDemoOwned(p.hostId)) && !(await seesDemo(c))) throw notFound('stay')

  // If this stay is also listed elsewhere, read those calendars before showing dates, so a guest is
  // never offered a night Airbnb sold this morning.
  await calendarSyncService.ensureFresh(p.id)

  const [host, amenities, reviews, bookedRanges, reviewableBookingCode, ratingBreakdown, similar, promotedIds, hasPaidStay] = await Promise.all([
    usersRepo.findById(p.hostId),
    propertiesRepo.amenitiesOf(p),
    reviewsRepo.visibleForProperty(p.id),
    propertiesRepo.unavailableRanges(p.id, todayISO(), p.checkInTime),
    user ? bookingService.reviewableCode(p.id, user.id) : null,
    reviewsRepo.breakdown(p.id),
    propertiesRepo.similar(p, await seesDemo(c)),
    promotionsRepo.livePropertyIds(todayISO()),
    user ? bookingService.hasPaidBooking(p.id, user.id) : false,
  ])
  // Stays and the businesses behind them are named for everyone. What still waits for a paid
  // booking is the owner's direct line and the exact address — a client's own site gives its own.
  const revealed = !!canPreview || hasPaidStay
  return c.json({
    property: {
      ...toPropertySummary(p), revealed, gallery: p.photos, amenities, reviews, bookedRanges, reviewableBookingCode, status: p.status, ratingBreakdown,
      similar: await clientSiteService.withBrands(similar), promoted: promotedIds.has(p.id), videoUrl: p.videoUrl ?? '',
      areaSqft: p.areaSqft, gatheringCapacity: p.gatheringCapacity, checkInTime: p.checkInTime, checkOutTime: p.checkOutTime,
      houseRules: p.houseRules, securityDeposit: p.securityDepositMinor / 100,
      dayUseSettings: p.dayUse.enabled ? {
        enabled: true, blockHours: p.dayUse.blockHours, price: discountedPrice(p.dayUse.priceMinor / 100, p.discountPct), extraHourPrice: p.dayUse.extraHourMinor / 100,
        opensAt: p.dayUse.opensAt, closesAt: p.dayUse.closesAt,
      } : null,
      dayUseFullPrice: p.dayUse.enabled && p.discountPct > 0 ? p.dayUse.priceMinor / 100 : null,
      host: {
        name: host?.name ?? 'Your host',
        joinedAt: host?.createdAt ?? p.createdAt,
        avatar: host?.avatarUrl ?? null,
        phone: revealed ? host?.phone ?? '' : null,
        email: revealed ? host?.email ?? '' : null,
      },
      brand: await clientSiteService.brandOf(p.hostId),
    },
  })
})

/** Busy hours on a date, for the day-use time picker. */
propertyRoutes.get('/properties/:slug/day', async (c) => {
  const date = c.req.query('date') ?? ''
  if (!isISODate(date)) throw new AppError(400, 'Choose a date.')
  const p = await propertiesRepo.findBySlug(c.req.param('slug'))
  if (!p || p.status !== 'Approved' || !p.dayUse.enabled) throw notFound('stay')
  if ((await isDemoOwned(p.hostId)) && !(await seesDemo(c))) throw notFound('stay')
  return c.json({ date, opensAt: p.dayUse.opensAt, closesAt: p.dayUse.closesAt, busy: await propertiesRepo.dayBusy(p, date) })
})

propertyRoutes.post('/properties/:slug/reviews', requireUser, async (c) => {
  const b = await body(c)
  await reviewService.post(currentUser(c), c.req.param('slug'), {
    bookingCode: str(b.bookingCode), rating: b.rating === undefined ? undefined : Number(b.rating),
    propertyRating: b.propertyRating === undefined ? undefined : Number(b.propertyRating), serviceRating: b.serviceRating === undefined ? undefined : Number(b.serviceRating),
    comment: str(b.comment),
  })
  return c.body(null, 201)
})
