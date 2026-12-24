import { C, col } from './db'

/**
 * Who the seed's content is visible to.
 *
 * The site keeps its demo listings after it opens — they are what makes a demo sign-in worth
 * anything — but an ordinary visitor must never meet one. A stranger shown fifteen invented
 * farmstays can try to book one, and would be right never to come back.
 *
 * So the data stays and the view narrows. Every public read of listings asks here first and drops
 * anything owned by a `demo-` account; a visitor signed in as one of those accounts, and your own
 * team in the control centre, see the lot.
 *
 * The test for "is this the seed's?" is ownership, not a flag on the listing. A flag would have to
 * be written onto the records already live on the site, and there is no safe way to reach in and do
 * that; ownership is already true of every record the seed made, and of nothing else.
 *
 * Note what this is not. It is a filter on what the website shows, not a permission: the listing is
 * still in the database and an address typed by hand still reaches the API. It keeps the seed out
 * of the shopfront, which is what it is for.
 */

/** Demo accounts change only when the seed runs or the control centre clears them. */
const TTL_MS = 60_000
let cache: { at: number; ids: Set<number> } | null = null

/** Drop the cache: call after seeding or clearing, so the next read sees the truth. */
export function forgetDemoAccounts(): void {
  cache = null
}

/**
 * The numeric ids of every demo account. One indexed read a minute at most, and on a site that
 * never had a seed it comes back empty and every caller below short-circuits to nothing.
 */
export async function demoAccountIds(): Promise<Set<number>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids
  const snap = await col(C.users).where('uid', '>=', 'demo-').where('uid', '<', 'demo.').get()
  const ids = new Set(snap.docs.map((d) => d.get('id')).filter((id): id is number => typeof id === 'number'))
  cache = { at: Date.now(), ids }
  return ids
}

/** Whether a listing's owner is one of the seed's accounts. */
export async function isDemoOwned(hostId: number): Promise<boolean> {
  return (await demoAccountIds()).has(hostId)
}

/**
 * The rows an ordinary visitor may see. `showDemo` comes from the request — see `seesDemo` in
 * `http/auth` — and every caller defaults to hiding, so a public surface nobody remembered to
 * think about errs towards showing too little rather than too much.
 */
export async function dropDemo<T extends { hostId: number }>(rows: T[], showDemo = false): Promise<T[]> {
  if (showDemo || !rows.length) return rows
  const demo = await demoAccountIds()
  return demo.size ? rows.filter((r) => !demo.has(r.hostId)) : rows
}
