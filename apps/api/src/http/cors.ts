import type { MiddlewareHandler } from 'hono'
import { cors } from 'hono/cors'

/**
 * Which other origins a browser may call this API from.
 *
 * Nothing by default. Every app that ships with the platform is served from this API's own origin,
 * or has `/api` proxied to it, so the browser never asks the question and no header is needed. An
 * app that has moved to its own origin and calls the API directly has to be named here, as a
 * comma-separated list of exact origins:
 *
 *   CORS_ORIGINS=https://admin.bookyourgetaway.in
 *
 * Exact origins only, never a wildcard: a credentialed request carries the session cookie, so an
 * origin on this list can read everything the person signed in there is allowed to read.
 *
 * Two things this does not do, both of which look like a CORS problem when they go wrong:
 *
 * - It does not send the session cookie anywhere. The cookie is `SameSite=Lax`, so the browser
 *   sends it to a *subdomain* of the site that set it — `admin.bookyourgetaway.in` reaching
 *   `bookyourgetaway.in` is cross-origin but still same-site — and refuses for a genuinely
 *   different site. An admin panel on some other domain entirely would need `SameSite=None` as
 *   well, which weakens the cross-site protection the whole API leans on. Keep it on a subdomain.
 * - It does not make the API reachable from a page we do not control. A browser asks first and
 *   obeys the answer; this only changes the answer for the origins named above.
 */
// Read per request rather than once at startup, so a test can set the list and see the effect, and
// re-split only when the setting itself changes, which on a running deployment is never.
let cache: { raw: string; list: string[] } | null = null

/** The origins this deployment answers to from elsewhere; empty means "only our own". */
export function corsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS ?? ''
  if (!cache || cache.raw !== raw) {
    cache = { raw, list: raw.split(',').map((origin) => origin.trim().replace(/\/+$/, '')).filter(Boolean) }
  }
  return cache.list
}

const policy = cors({
  origin: (origin) => (corsOrigins().includes(origin) ? origin : null),
  credentials: true,
  allowHeaders: ['Content-Type'],
  allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  // A day, so the browser stops asking before every write.
  maxAge: 86400,
})

export const corsPolicy: MiddlewareHandler = async (c, next) => {
  // No list, no headers: the request is answered exactly as it was before any of this existed.
  if (!corsOrigins().length) return next()
  return policy(c, next)
}
