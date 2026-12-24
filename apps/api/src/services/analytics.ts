import {
  addDays, bookingPaid, clientScope, deviceFor, emptyDay, isGa4Id, isGtmId, isMetaPixelId, scopeHostId,
  sourceFor, todayISO, toSlices, defaultAnalytics,
  type AdminAnalytics, type AnalyticsReport, type AnalyticsScope, type AnalyticsSettings, type ClientPerformance,
  type DayCounts, type DayPoint, type ListingPerformance, type Me, type SeoReport, type Slice, type VisitBeacon,
} from '@meridian/shared'
import { analyticsRepo, clientSitesRepo, contentRepo, decodeKey, propertiesRepo, usersRepo } from '../repositories'
import { withDefaults, type BookingDoc } from '../repositories/bookings'
import type { PropertyDoc } from '../repositories/properties'
import { clientSiteService } from './clientSites'
import { C, all, col } from '../store/db'
import { AppError } from '../http/errors'

// The reports behind the Analytics screens. Visits come from our own counting; bookings, payments
// and listings come from the records that already exist, which is why the money charts are right
// from the first day even though nobody has been counted yet.

export const analyticsSettings = async (): Promise<AnalyticsSettings> => {
  const { analytics } = await contentRepo.settings()
  return { ...defaultAnalytics, ...(analytics ?? {}) }
}

/** A booking counts towards the day it was made, which is the day the visit turned into money. */
const dayOf = (iso: string) => iso.slice(0, 10)

interface BookingRow {
  date: string
  propertyId: number
  hostId: number
  revenue: number
  counted: boolean
}

/** Every booking in the range, reduced to what the charts need. */
async function bookingRows(from: string, to: string, hostId?: number): Promise<BookingRow[]> {
  const query = hostId === undefined ? col(C.bookings) : col(C.bookings).where('hostId', '==', hostId)
  const rows = (await all<BookingDoc>(query)).map(withDefaults)
  return rows
    .filter((b) => {
      const date = dayOf(b.createdAt)
      return date >= from && date <= to && (hostId === undefined || b.hostId === hostId)
    })
    .map((b) => ({
      date: dayOf(b.createdAt),
      propertyId: b.propertyId,
      hostId: b.hostId,
      revenue: bookingPaid(b as never) ? (b.totalMinor - (b.refundedMinor ?? 0)) / 100 : 0,
      counted: bookingPaid(b as never),
    }))
}

const sum = (ns: number[]) => Math.round(ns.reduce((t, n) => t + n, 0) * 100) / 100

/** Adds a list of days together into one. */
function fold(days: DayCounts[]): DayCounts {
  const out = emptyDay('')
  for (const d of days) {
    out.views += d.views
    out.visitors += d.visitors
    for (const [k, n] of Object.entries(d.paths ?? {})) out.paths[k] = (out.paths[k] ?? 0) + n
    for (const [k, n] of Object.entries(d.sources ?? {})) out.sources[k] = (out.sources[k] ?? 0) + n
    for (const [k, n] of Object.entries(d.listings ?? {})) out.listings[k] = (out.listings[k] ?? 0) + n
    for (const k of ['mobile', 'tablet', 'desktop'] as const) out.devices[k] += d.devices?.[k] ?? 0
  }
  return out
}

const totalsFrom = (folded: DayCounts, bookings: BookingRow[]) => {
  const counted = bookings.filter((b) => b.counted)
  return {
    views: folded.views,
    visitors: folded.visitors,
    bookings: bookings.length,
    revenue: sum(counted.map((b) => b.revenue)),
    conversion: folded.visitors ? Math.round((bookings.length / folded.visitors) * 1000) / 10 : null,
  }
}

/** Reads a range, and the same length of time immediately before it for the comparison. */
function window(days: number) {
  const to = todayISO()
  const from = addDays(to, -(days - 1))
  return { from, to, days, prevTo: addDays(from, -1), prevFrom: addDays(from, -days) }
}

const SOURCE_LABELS: Record<string, string> = { direct: 'Direct', search: 'Search engines', social: 'Social' }

async function buildReport(scope: AnalyticsScope, days: number, hostId?: number): Promise<AnalyticsReport> {
  const w = window(days)
  const [current, previous, bookings, prevBookings, settings, everCollected] = await Promise.all([
    analyticsRepo.range(scope, w.from, w.to),
    analyticsRepo.range(scope, w.prevFrom, w.prevTo),
    bookingRows(w.from, w.to, hostId),
    bookingRows(w.prevFrom, w.prevTo, hostId),
    analyticsSettings(),
    analyticsRepo.everCollected(),
  ])

  const bookingsByDay = new Map<string, BookingRow[]>()
  for (const b of bookings) bookingsByDay.set(b.date, [...(bookingsByDay.get(b.date) ?? []), b])

  const series: DayPoint[] = current.map((d) => {
    const rows = bookingsByDay.get(d.date) ?? []
    return {
      date: d.date,
      views: d.views,
      visitors: d.visitors,
      bookings: rows.length,
      revenue: sum(rows.filter((r) => r.counted).map((r) => r.revenue)),
    }
  })

  const folded = fold(current)
  // A client's traffic figures are their own website's. Their *listings*, though, are looked at on
  // the marketplace as well, and those views are theirs too — a client whose stays are mostly found
  // through the marketplace would otherwise be shown nothing at all against them.
  const listingViews = { ...folded.listings }
  if (hostId !== undefined) {
    const market = fold(await analyticsRepo.range('marketplace', w.from, w.to))
    for (const [id, n] of Object.entries(market.listings)) listingViews[id] = (listingViews[id] ?? 0) + n
  }
  const listings = await listingPerformance(listingViews, bookings, hostId)

  return {
    range: { from: w.from, to: w.to, days },
    totals: totalsFrom(folded, bookings),
    previous: totalsFrom(fold(previous), prevBookings),
    series,
    topPages: toSlices(folded.paths, 10, decodeKey),
    sources: toSlices(folded.sources, 8, (k) => SOURCE_LABELS[k] ?? k),
    devices: toSlices(folded.devices as unknown as Record<string, number>, 3, (k) => k[0].toUpperCase() + k.slice(1)),
    listings,
    integrations: {
      ga4: isGa4Id(settings.ga4),
      metaPixel: isMetaPixelId(settings.metaPixel),
      gtm: isGtmId(settings.gtm),
      searchConsole: !!settings.searchConsole.trim(),
    },
    collecting: settings.enabled && everCollected,
  }
}

/** Listings ranked by how often they were looked at, joined with what each one actually booked. */
async function listingPerformance(views: Record<string, number>, bookings: BookingRow[], hostId?: number): Promise<ListingPerformance[]> {
  const byListing = new Map<number, { bookings: number; revenue: number }>()
  for (const b of bookings) {
    const row = byListing.get(b.propertyId) ?? { bookings: 0, revenue: 0 }
    byListing.set(b.propertyId, { bookings: row.bookings + 1, revenue: row.revenue + (b.counted ? b.revenue : 0) })
  }
  const ids = new Set<number>([...Object.keys(views).map(Number).filter(Boolean), ...byListing.keys()])
  const rows = await Promise.all([...ids].map(async (id) => {
    const p = await propertiesRepo.get(id)
    if (!p || (hostId !== undefined && p.hostId !== hostId)) return null
    const seen = views[String(id)] ?? 0
    const booked = byListing.get(id) ?? { bookings: 0, revenue: 0 }
    return {
      id, title: p.title, slug: p.slug, views: seen,
      bookings: booked.bookings,
      revenue: Math.round(booked.revenue * 100) / 100,
      conversion: seen ? Math.round((booked.bookings / seen) * 1000) / 10 : null,
    }
  }))
  return (rows.filter(Boolean) as ListingPerformance[])
    .sort((a, b) => b.views - a.views || b.bookings - a.bookings)
    .slice(0, 25)
}

export const analyticsService = {
  settings: analyticsSettings,

  /**
   * One page view. Rejected silently when counting is switched off: a page that keeps sending
   * beacons to a site that has turned this off should not be told anything about it.
   */
  async collect(beacon: VisitBeacon, origin: string) {
    const settings = await analyticsSettings()
    if (!settings.enabled) return { counted: false }

    const host = (() => {
      try { return new URL(origin).hostname } catch { return '' }
    })()
    // Which numbers this belongs to is decided here from the address the browser actually came
    // from, never from the body: a page cannot put its visits into another client's report.
    const site = host ? await clientSitesRepo.byAddress(host, clientSiteService.baseDomain()) : null
    if (site && !settings.trackClientSites) return { counted: false }
    const scope: AnalyticsScope = site ? clientScope(site.hostId) : 'marketplace'

    const path = (beacon.path || '/').split('?')[0].split('#')[0].slice(0, 200)
    const { source, via } = sourceFor(beacon.referrer ?? '', host)
    await analyticsRepo.record({
      scope,
      date: todayISO(),
      path,
      source: source === 'referral' ? via : source,
      device: deviceFor(beacon.width ?? 1280),
      first: !!beacon.first,
      propertyId: beacon.propertyId,
    })
    return { counted: true }
  },

  /** A client's own numbers: their website, their listings, their bookings. */
  async forHost(host: Me, days: number) {
    return buildReport(clientScope(host.id), clamp(days), host.id)
  },

  /** The control centre's: the marketplace, plus every client ranked beside it. */
  async forAdmin(days: number): Promise<AdminAnalytics> {
    const range = clamp(days)
    const w = window(range)
    const [report, everyScope, clients, seo] = await Promise.all([
      buildReport('marketplace', range),
      analyticsRepo.rangeAll(w.from, w.to),
      clientPerformance(w.from, w.to),
      seoReport(w.from, w.to),
    ])
    const clientDays = everyScope.filter((d) => d.scope !== 'marketplace')
    const acrossClients = fold(clientDays as DayCounts[])
    return {
      ...report,
      clients,
      seo,
      acrossClientSites: {
        views: acrossClients.views,
        visitors: acrossClients.visitors,
        sites: new Set(clientDays.map((d) => d.scope)).size,
      },
    }
  },
}

const clamp = (days: number) => (Number.isFinite(days) ? Math.min(365, Math.max(1, Math.round(days))) : 30)

/** Every client, ranked by what their own website and listings did over the range. */
async function clientPerformance(from: string, to: string): Promise<ClientPerformance[]> {
  const [days, sites, bookings, hosts, properties] = await Promise.all([
    analyticsRepo.rangeAll(from, to),
    clientSitesRepo.list(),
    bookingRows(from, to),
    usersRepo.allHosts(),
    all<PropertyDoc>(col(C.properties)),
  ])
  const visitsByHost = new Map<number, { views: number; visitors: number }>()
  for (const d of days) {
    const hostId = scopeHostId(d.scope)
    if (hostId === null) continue
    const row = visitsByHost.get(hostId) ?? { views: 0, visitors: 0 }
    visitsByHost.set(hostId, { views: row.views + (d.views ?? 0), visitors: row.visitors + (d.visitors ?? 0) })
  }
  const siteByHost = new Map(sites.map((s) => [s.hostId, s]))
  const rows = hosts.map((h) => {
    const mine = bookings.filter((b) => b.hostId === h.id)
    const visits = visitsByHost.get(h.id) ?? { views: 0, visitors: 0 }
    const site = siteByHost.get(h.id)
    return {
      hostId: h.id,
      name: h.name,
      site: site?.domain?.name || site?.published?.slug || '',
      listings: properties.filter((p) => p.hostId === h.id && p.status === 'Approved').length,
      views: visits.views,
      visitors: visits.visitors,
      bookings: mine.length,
      revenue: sum(mine.filter((b) => b.counted).map((b) => b.revenue)),
    }
  })
  return rows
    .filter((r) => r.listings || r.bookings || r.views)
    .sort((a, b) => b.revenue - a.revenue || b.views - a.views)
    .slice(0, 50)
}

/** How findable the marketplace is, counted from what is actually published. */
async function seoReport(from: string, to: string): Promise<SeoReport> {
  const [properties, pages, destinations, days, settings] = await Promise.all([
    all<PropertyDoc>(col(C.properties)),
    contentRepo.allPages(),
    propertiesRepo.destinations(true),
    analyticsRepo.range('marketplace', from, to),
    analyticsSettings(),
  ])
  const live = properties.filter((p) => p.status === 'Approved')
  const published = pages.filter((p) => p.published !== false)
  // The same list sitemap.xml is built from, so the figure matches the file a crawler reads.
  const sitemapUrls = 4 + live.length + destinations.reduce((n, d) => n + 1 + d.types.length, 0) + published.length

  const folded = fold(days)
  const engines: Record<string, number> = {}
  let searchVisits = 0
  for (const [key, n] of Object.entries(folded.sources)) {
    if (key === 'search') { searchVisits += n; engines['Search engines'] = (engines['Search engines'] ?? 0) + n; continue }
    if (/google|bing|duckduckgo|yahoo|ecosia|baidu|yandex|brave/i.test(key)) {
      searchVisits += n
      engines[key] = (engines[key] ?? 0) + n
    }
  }

  return {
    sitemapUrls,
    liveListings: live.length,
    thinDescriptions: live.filter((p) => (p.description ?? '').trim().length < 200).length,
    withoutPhotos: live.filter((p) => !p.coverImageUrl && !(p.photos ?? []).length).length,
    publishedPages: published.length,
    draftPages: pages.length - published.length,
    searchVisits,
    engines: toSlices(engines, 6),
    searchConsoleVerified: !!settings.searchConsole.trim(),
  }
}

export function assertHost(user: Me) {
  if (user.role !== 'host' && user.role !== 'admin') throw new AppError(403, 'That is not yours to see.')
}

export type { Slice }
