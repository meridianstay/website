import { Hono } from 'hono'
import { TYPE_SLUGS, formatPrice, type PropertyType } from '@meridian/shared'
import { clientSitesRepo, contentRepo, propertiesRepo } from '../repositories'
import { clientSiteService } from '../services/clientSites'
import type { AppEnv } from '../http/auth'
import { isDemoOwned } from '../store/demoVisibility'

// What a link to this site looks like when it is pasted into WhatsApp, Instagram or Facebook.
//
// The site is a single-page app: the HTML every page is served from carries one set of tags, so
// every stay shared anywhere showed the same generic card. Google runs the JavaScript and sees the
// real ones; the chat and social crawlers never do. They get this instead — the same address, in a
// small document written on the server with that page's own title, words and photograph.
//
// Only crawlers are sent here (see the routes in scripts/build-vercel.mjs). A person who somehow
// lands on it is moved to the real page immediately.

export const previewRoutes = new Hono<AppEnv>()

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** One line, no markup, short enough that a chat will show all of it. */
const summarise = (text: string, limit = 200) => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1).replace(/[\s,;.]+\S*$/, '')}…`
}

interface Card {
  title: string
  description: string
  image: string
  url: string
  kind: 'website' | 'article' | 'product'
}

function render(card: Card, siteName: string): string {
  const t = esc(card.title)
  const d = esc(card.description)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
<link rel="canonical" href="${esc(card.url)}">
<meta property="og:type" content="${card.kind}">
<meta property="og:site_name" content="${esc(siteName)}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${esc(card.url)}">
${card.image ? `<meta property="og:image" content="${esc(card.image)}">
<meta property="og:image:alt" content="${t}">` : ''}
<meta name="twitter:card" content="${card.image ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
${card.image ? `<meta name="twitter:image" content="${esc(card.image)}">` : ''}
<meta http-equiv="refresh" content="0; url=${esc(card.url)}">
</head>
<body>
<h1>${t}</h1>
<p>${d}</p>
<p><a href="${esc(card.url)}">Continue to ${t}</a></p>
</body>
</html>
`
}

const origin = (c: { req: { url: string; header: (k: string) => string | undefined } }) => {
  const url = new URL(c.req.url)
  const host = c.req.header('x-forwarded-host') ?? url.host
  return `${c.req.header('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${host}`
}

/** The card for one address, or null where there is nothing better to say than the site's own. */
async function cardFor(path: string, base: string): Promise<Card | null> {
  const url = `${base}${path}`

  const stay = /^\/stays\/([^/?#]+)/.exec(path)
  if (stay) {
    const p = await propertiesRepo.findBySlug(decodeURIComponent(stay[1]))
    if (!p || p.status !== 'Approved') return null
    // Crawlers are nobody's demo sign-in: a seeded stay gets the site's own card, not its own.
    if (await isDemoOwned(p.hostId)) return null
    const price = formatPrice(Math.round((p.pricePerNightMinor / 100) * (1 - (p.discountPct ?? 0) / 100)))
    const where = `${p.city}, ${p.region}`
    const rated = p.reviewCount > 0 ? ` · ${p.ratingAvg.toFixed(1)}★ from ${p.reviewCount} ${p.reviewCount === 1 ? 'review' : 'reviews'}` : ''
    return {
      title: `${p.title} — ${where}`,
      description: summarise(`${price} a night · sleeps ${p.maxGuests}${rated}. ${p.description ?? ''}`),
      image: p.coverImageUrl || (p.photos ?? [])[0] || '',
      url,
      kind: 'product',
    }
  }

  const destination = /^\/destinations\/([^/?#]+)(?:\/([^/?#]+))?/.exec(path)
  if (destination) {
    const places = await propertiesRepo.destinations()
    const place = places.find((d) => d.slug === decodeURIComponent(destination[1]))
    if (!place) return null
    const type = destination[2]
      ? (Object.entries(TYPE_SLUGS).find(([, s]) => s === destination[2])?.[0] as PropertyType | undefined)
      : undefined
    const what = type ? `${type.toLowerCase()}s` : 'places to stay'
    return {
      title: `${what[0].toUpperCase()}${what.slice(1)} in ${place.name}`,
      description: summarise(`${place.stays} handpicked ${what} in ${place.name}${place.region ? `, ${place.region}` : ''}. Book direct, pay no booking fee.`),
      image: place.image || '',
      url,
      kind: 'website',
    }
  }

  const page = /^\/([a-z0-9-]+)\/?$/.exec(path)
  if (page) {
    const content = await contentRepo.publishedPage(page[1])
    if (!content) return null
    return { title: content.title, description: summarise(content.intro || content.title), image: '', url, kind: 'article' }
  }

  return null
}

/** A client's own website, which is a different business with a different name. */
async function clientCard(hostname: string, base: string): Promise<Card | null> {
  const site = await clientSitesRepo.byAddress(hostname, clientSiteService.baseDomain())
  const content = site?.published
  if (!content) return null
  return {
    title: content.businessName,
    description: summarise(content.tagline || content.about || content.businessName),
    image: content.logoUrl || '',
    url: `${base}/`,
    kind: 'website',
  }
}

previewRoutes.get('/preview/*', async (c) => {
  const base = origin(c)
  // The app is mounted under /api, so the request path still carries that prefix here.
  const path = `/${c.req.path.replace(/^.*?\/preview\/?/, '')}`
  const hostname = (c.req.header('x-forwarded-host') ?? new URL(c.req.url).host).split(':')[0]

  try {
    const site = await clientCard(hostname, base)
    const card = site && (path === '/' || path === '') ? site : await cardFor(path, base)
    const { branding, homepage } = await contentRepo.settings()
    const siteName = site?.title ?? `${branding.apps.website.name}${branding.apps.website.accent}`
    const fallback: Card = {
      title: siteName,
      description: summarise(homepage?.heroSubtitle || 'Handpicked farmstays, forest cottages, resorts and pool villas across India.'),
      image: '',
      url: `${base}${path}`,
      kind: 'website',
    }
    return c.html(render(card ?? fallback, siteName), 200, {
      // Crawlers re-read a link often; a few minutes keeps a changed price from going stale.
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    })
  } catch {
    // A preview must never be the reason a link looks broken.
    return c.html(render({ title: 'BookYourGetaway', description: '', image: '', url: base, kind: 'website' }, 'BookYourGetaway'), 200)
  }
})
