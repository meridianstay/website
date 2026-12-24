import type { Context, MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { beforeLaunch, type Me, type UserRole } from '@meridian/shared'
import { contentRepo } from '../repositories/content'
import { authService, type Portal } from '../services/auth'

export type AppEnv = { Variables: { user: Me | null; uid: string | null } }

const COOKIE = 'ms_session'
const isProd = process.env.NODE_ENV === 'production'
// Set COOKIE_DOMAIN=.bookyourgetaway.in when apps move to subdomains so they share the session.
const domain = () => process.env.COOKIE_DOMAIN || undefined

/** Verifies a Firebase ID token for a portal and sets the session cookie. */
export async function signIn(c: Context, idToken: string, portal: Portal) {
  const { user, cookie, expires } = await authService.signIn(idToken, portal)
  setCookie(c, COOKIE, cookie, { httpOnly: true, sameSite: 'Lax', secure: isProd, path: '/', expires, domain: domain() })
  return user
}

export async function signOut(c: Context<AppEnv>) {
  const uid = c.get('uid')
  if (uid) await authService.signOutEverywhere(uid)
  deleteCookie(c, COOKIE, { path: '/', domain: domain() })
}

/** Loads the signed-in user (or null) for every request. */
export const loadUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const cookie = getCookie(c, COOKIE)
  const signedIn = cookie ? await authService.userForCookie(cookie) : null
  c.set('user', signedIn?.me ?? null)
  c.set('uid', signedIn?.uid ?? null)
  await next()
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('user')) return c.json({ error: 'Please log in to continue.' }, 401)
  await next()
}

export const requireRole = (...roles: UserRole[]): MiddlewareHandler<AppEnv> => async (c, next) => {
  const user = c.get('user')
  if (!user) return c.json({ error: 'Please log in to continue.' }, 401)
  if (!roles.includes(user.role)) return c.json({ error: 'You don’t have access to this area.' }, 403)
  await next()
}

/**
 * Whether this viewer may see the seed's demo content.
 *
 * Two kinds of people may on sight: somebody signed in with one of the demo accounts, which is the
 * whole point of keeping them, and your own team, who need to see what is on the site before
 * deciding whether to clear it.
 *
 * And everybody, while the website is still held behind its countdown. Anyone through the shutter
 * before opening day arrived with the preview key or is an admin, and a preview of an empty
 * marketplace shows a client nothing — the link is handed out precisely so the demo content can be
 * walked through. It falls away by itself on opening day, with no switch to remember, and it hands
 * out nothing extra: after that, `?preview=1` unlocks no content it did not already have.
 *
 * Settings are cached, so the extra read costs nothing in ordinary traffic.
 */
export async function seesDemo(c: Context<AppEnv>): Promise<boolean> {
  if (c.get('uid')?.startsWith('demo-') || c.get('user')?.role === 'admin') return true
  return beforeLaunch((await contentRepo.settings()).launch)
}

/** The signed-in user; only call after requireUser/requireRole. */
export const currentUser = (c: Context<AppEnv>) => c.get('user')!
export const currentUid = (c: Context<AppEnv>) => c.get('uid')!

/** Reads a JSON body, treating a missing or broken body as empty. */
export const body = async (c: Context): Promise<Record<string, unknown>> => (await c.req.json().catch(() => ({}))) ?? {}
