// Who comes to the site, what they look at, and what it turns into.
//
// The counting is our own: a page sends one short beacon, the API adds it to that day's totals,
// and nothing about a person is kept — no address, no name, no path through the site, only how
// many. Google Analytics and the Meta pixel can be attached alongside for anyone who wants their
// reports as well; they are extra, and the charts here work whether or not they are switched on.

/** Whose numbers these are: the marketplace itself, or one client's own website. */
export type AnalyticsScope = 'marketplace' | `client:${number}`

export const clientScope = (hostId: number): AnalyticsScope => `client:${hostId}`
export const scopeHostId = (scope: string): number | null => {
  const m = /^client:(\d+)$/.exec(scope)
  return m ? Number(m[1]) : null
}

export type Device = 'mobile' | 'tablet' | 'desktop'

/** A phone below 768, a tablet below 1024, a computer above. The page sends its own width. */
export const deviceFor = (width: number): Device => (width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop')

/** Where a visit came from, worked out from the page that linked to it. */
export type Source = 'direct' | 'search' | 'social' | 'referral'

const SEARCH = ['google.', 'bing.', 'duckduckgo.', 'yahoo.', 'ecosia.', 'baidu.', 'yandex.', 'brave.']
const SOCIAL = ['facebook.', 'instagram.', 'twitter.', 'x.com', 'linkedin.', 'pinterest.', 'youtube.', 'whatsapp.', 'reddit.', 't.co']

/**
 * Classifies a referrer. Anything from our own address is someone moving around the site, which is
 * not a new source, so it counts as direct.
 */
export function sourceFor(referrer: string, ownHost: string): { source: Source; via: string } {
  if (!referrer) return { source: 'direct', via: 'Direct' }
  let host: string
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return { source: 'direct', via: 'Direct' }
  }
  if (!host || host === ownHost.toLowerCase().replace(/^www\./, '')) return { source: 'direct', via: 'Direct' }
  if (SEARCH.some((s) => host.startsWith(s) || host.includes(`.${s}`))) return { source: 'search', via: host }
  if (SOCIAL.some((s) => host.startsWith(s) || host.includes(`.${s}`))) return { source: 'social', via: host }
  return { source: 'referral', via: host }
}

/** One beacon from a page. Everything is optional: a blocked or half-loaded page still counts. */
export interface VisitBeacon {
  /** The path looked at, without the query string. */
  path: string
  /** The page that linked here, or empty. */
  referrer?: string
  /** Viewport width, for the phone/tablet/computer split. */
  width?: number
  /** True on this browser's first page of the day, which is what makes a visitor rather than a view. */
  first?: boolean
  /** Set on a stay's page, so a listing's own views can be counted. */
  propertyId?: number
  /** The visitor's language, as the page is being read. */
  lang?: string
}

/** A day's counting for one scope. Written by increments, so two pages at once cannot lose one. */
export interface DayCounts {
  date: string
  views: number
  visitors: number
  /** Views by path. Only the busiest are kept; the rest fall into "Other". */
  paths: Record<string, number>
  /** Views by where they came from: `direct`, `search`, `social`, or the referring site. */
  sources: Record<string, number>
  devices: Record<Device, number>
  /** Views of a stay's own page, keyed by listing id. */
  listings: Record<string, number>
}

export const emptyDay = (date: string): DayCounts => ({
  date, views: 0, visitors: 0, paths: {}, sources: {}, devices: { mobile: 0, tablet: 0, desktop: 0 }, listings: {},
})

/** What the page is sent for the charts: one row per day, already joined with the bookings. */
export interface DayPoint {
  date: string
  views: number
  visitors: number
  bookings: number
  /** Paid by guests that day, after refunds. */
  revenue: number
}

/** A named slice of a total, for the bars and the tables. */
export interface Slice {
  label: string
  value: number
  /** Share of the whole, 0–100, already worked out so the page does no arithmetic. */
  share: number
}

export interface Totals {
  views: number
  visitors: number
  bookings: number
  revenue: number
  /** Bookings per hundred visitors. Null when nobody has visited yet. */
  conversion: number | null
}

/** Which outside reports are attached, so the page can say so without exposing the ids. */
export interface IntegrationStatuses {
  ga4: boolean
  metaPixel: boolean
  gtm: boolean
  searchConsole: boolean
}

/** A listing, with how often it was looked at and what came of it. */
export interface ListingPerformance {
  id: number
  title: string
  slug: string
  views: number
  bookings: number
  revenue: number
  /** Bookings per hundred views of this listing. Null when it has not been looked at. */
  conversion: number | null
}

/** The report both panels draw, scoped to whoever asked for it. */
export interface AnalyticsReport {
  range: { from: string; to: string; days: number }
  totals: Totals
  /** The same length of time immediately before, for the up-or-down arrows. */
  previous: Totals
  series: DayPoint[]
  topPages: Slice[]
  sources: Slice[]
  devices: Slice[]
  listings: ListingPerformance[]
  integrations: IntegrationStatuses
  /** False until the first beacon lands, so a page can explain itself rather than show zeroes. */
  collecting: boolean
}

/** One client, as the control centre ranks them. */
export interface ClientPerformance {
  hostId: number
  name: string
  /** Their website's address, or empty where they have not set one up. */
  site: string
  listings: number
  views: number
  visitors: number
  bookings: number
  revenue: number
}

/** How findable the site is. Counted from what is actually published, not guessed at. */
export interface SeoReport {
  /** Addresses in sitemap.xml right now. */
  sitemapUrls: number
  liveListings: number
  /** Live listings whose description is too short for a search engine to make anything of. */
  thinDescriptions: number
  /** Live listings with no photo, which are left out of image search. */
  withoutPhotos: number
  publishedPages: number
  /** Content pages still marked draft, so they are written but invisible. */
  draftPages: number
  /** Visits that arrived from a search engine, over the range. */
  searchVisits: number
  /** Which search engines, busiest first. */
  engines: Slice[]
  searchConsoleVerified: boolean
}

export interface AdminAnalytics extends AnalyticsReport {
  clients: ClientPerformance[]
  seo: SeoReport
  /** The marketplace and every client site added together, for the headline figures. */
  acrossClientSites: { views: number; visitors: number; sites: number }
}

export interface AnalyticsSettings {
  /** Our own counting. Off means no beacon is accepted and nothing is written. */
  enabled: boolean
  /** A GA4 measurement id, "G-XXXXXXXXXX". Empty leaves Google out. */
  ga4: string
  /** A Meta pixel id: digits only. */
  metaPixel: string
  /** A Google Tag Manager container, "GTM-XXXXXXX", for running tags from there instead. */
  gtm: string
  /** The token Search Console asks to find in a <meta> tag. */
  searchConsole: string
  /** Days of daily counts to keep. Older days are swept up by the nightly job. */
  retentionDays: number
  /** Count visits to clients' own websites too, so they have numbers of their own. */
  trackClientSites: boolean
}

export const defaultAnalytics: AnalyticsSettings = {
  enabled: true,
  ga4: '',
  metaPixel: '',
  gtm: '',
  searchConsole: '',
  retentionDays: 400,
  trackClientSites: true,
}

export const isGa4Id = (s: string) => /^G-[A-Z0-9]{6,12}$/.test(s.trim())
export const isMetaPixelId = (s: string) => /^\d{8,20}$/.test(s.trim())
export const isGtmId = (s: string) => /^GTM-[A-Z0-9]{4,10}$/.test(s.trim())

/** What a client may attach to their own website, separate from the platform's own tags. */
export interface ClientAnalytics {
  ga4: string
  metaPixel: string
}

export const blankClientAnalytics = (): ClientAnalytics => ({ ga4: '', metaPixel: '' })

/** The percentage change between two numbers, or null when there is nothing to compare against. */
export function change(now: number, before: number): number | null {
  if (!before) return now ? null : 0
  return Math.round(((now - before) / before) * 1000) / 10
}

/** Turns a count map into shares of the whole, biggest first, with a tail rolled into "Other". */
export function toSlices(counts: Record<string, number>, keep = 8, rename?: (key: string) => string): Slice[] {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0)
  if (!total) return []
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1])
  const head = rows.slice(0, keep)
  const tail = rows.slice(keep).reduce((sum, [, n]) => sum + n, 0)
  const slice = ([key, value]: [string, number]): Slice => ({
    label: rename ? rename(key) : key,
    value,
    share: Math.round((value / total) * 1000) / 10,
  })
  const out = head.map(slice)
  if (tail) out.push({ label: 'Other', value: tail, share: Math.round((tail / total) * 1000) / 10 })
  return out
}
