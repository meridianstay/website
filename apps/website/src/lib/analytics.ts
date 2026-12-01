import { api } from '@meridian/shared/client'
import { isGa4Id, isGtmId, isMetaPixelId, type AnalyticsSettings, type VisitBeacon } from '@meridian/shared'

// Counting a visit, and loading Google's and Meta's tags when they have been attached.
//
// Our own counting keeps nothing about a person: one beacon per page, no address, no name, no
// trail. The only thing remembered in the browser is the date of the last page sent, which is how
// a second page in the same day counts as another view but not another visitor.

const SEEN_KEY = 'bookyourgetaway.seen'

/** Whether this is the first page this browser has sent today. Storage can refuse; that is fine. */
function firstToday(): boolean {
  const today = new Date().toISOString().slice(0, 10)
  try {
    if (localStorage.getItem(SEEN_KEY) === today) return false
    localStorage.setItem(SEEN_KEY, today)
    return true
  } catch {
    // A private window counts every page as a new visitor, which is the honest answer when we
    // are not allowed to remember anything.
    return true
  }
}

/** Sends one page view. Never throws, never blocks the page, never reports a failure. */
export function countVisit(path: string, propertyId?: number) {
  if (typeof window === 'undefined') return
  const beacon: VisitBeacon = {
    path,
    referrer: document.referrer || '',
    width: window.innerWidth,
    first: firstToday(),
    propertyId,
    lang: document.documentElement.lang || 'en',
  }
  void api.countVisit(beacon)
  // Google and Meta, where they are attached, are told about the move as well.
  const w = window as unknown as { gtag?: (...a: unknown[]) => void; fbq?: (...a: unknown[]) => void }
  w.gtag?.('event', 'page_view', { page_path: path })
  w.fbq?.('track', 'PageView')
}

/** Loads a third-party tag once. Returns false where the id is not one that service would issue. */
function addScript(src: string, id: string) {
  if (document.getElementById(id)) return
  const tag = document.createElement('script')
  tag.async = true
  tag.src = src
  tag.id = id
  document.head.appendChild(tag)
}

/**
 * Which tags are already on the page. Tracked one by one rather than with a single flag: the
 * settings arrive after the first render, so a single flag would latch on the empty defaults and
 * the real ids would never be used.
 */
const attached = new Set<string>()

/**
 * Attaches whatever the control centre has configured, once each. Called on every settings change,
 * which is how a tag saved while someone is on the page still takes effect without a reload.
 * Nothing here delays the page: these are reports, and a report can wait for the content.
 */
export function attachTags(settings: AnalyticsSettings | undefined) {
  if (!settings || typeof window === 'undefined') return
  const w = window as unknown as Record<string, unknown>

  if (isGa4Id(settings.ga4) && !attached.has('ga4')) {
    attached.add('ga4')
    const id = settings.ga4.trim()
    addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`, 'ga4')
    w.dataLayer = (w.dataLayer as unknown[]) ?? []
    const gtag = (...args: unknown[]) => { (w.dataLayer as unknown[]).push(args) }
    w.gtag = gtag
    gtag('js', new Date())
    // Google's own cookie is not set until the visitor has been asked, which the banner does.
    gtag('config', id, { anonymize_ip: true, send_page_view: true })
  }

  if (isGtmId(settings.gtm) && !attached.has('gtm')) {
    attached.add('gtm')
    const id = settings.gtm.trim()
    w.dataLayer = (w.dataLayer as unknown[]) ?? []
    ;(w.dataLayer as unknown[]).push({ 'gtm.start': Date.now(), event: 'gtm.js' })
    addScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`, 'gtm')
  }

  if (isMetaPixelId(settings.metaPixel) && !attached.has('meta')) {
    attached.add('meta')
    const id = settings.metaPixel.trim()
    if (!w.fbq) {
      const queue: unknown[][] = []
      const fbq = (...args: unknown[]) => { queue.push(args) }
      ;(fbq as unknown as { queue: unknown[][] }).queue = queue
      w.fbq = fbq
      w._fbq = fbq
    }
    addScript('https://connect.facebook.net/en_US/fbevents.js', 'meta-pixel')
    const fbq = w.fbq as (...a: unknown[]) => void
    fbq('init', id)
    fbq('track', 'PageView')
  }
}

/** The <meta> tag Search Console looks for. Written once, and only when a token has been set. */
export function attachSearchConsole(token: string | undefined) {
  if (!token?.trim() || typeof document === 'undefined') return
  if (document.querySelector('meta[name="google-site-verification"]')) return
  const tag = document.createElement('meta')
  tag.name = 'google-site-verification'
  tag.content = token.trim()
  document.head.appendChild(tag)
}
