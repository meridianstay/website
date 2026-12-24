import { type DemoInventory, hasDemoData } from '@meridian/shared'
import { C, col, firestore } from './db'
import { auth } from './firebase'
import { DEMO_COUPONS } from './seed'
import { forgetDemoAccounts } from './demoVisibility'

/**
 * What the seed put on a site, and how to take it off again before the doors open for real.
 *
 * `resetDemo` next door is the opposite number: it wipes every listing and books a fresh set, which
 * is right for a client preview and ruinous the week before launch. This one removes only what the
 * seed created, so a real listing onboarded early is left standing.
 *
 * Demo accounts are the thread everything hangs from. Each has a `uid` of `demo-<key>`, and every
 * listing, booking and review points at its owner by that account's numeric `id`.
 *
 * Deliberately left alone: site settings, content pages, the amenity list, the audit log (which
 * records the clearance itself), and enquiries in Messages — a real visitor's "tell me when you
 * open" is sitting in there beside the seeded ones, and no rule separates them.
 */

const NOTHING: DemoInventory = { accounts: 0, listings: 0, bookings: 0, reviews: 0, coupons: 0, promotions: 0 }

export const isEmpty = (found: DemoInventory) => !hasDemoData(found)

/** `in` takes at most thirty values, and a seeded site is near that already. */
const chunked = <T>(values: T[], size = 30): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size))
  return out
}

async function where(name: string, field: string, values: (number | string)[]) {
  if (!values.length) return []
  const groups = await Promise.all(chunked(values).map((group) => col(name).where(field, 'in', group).get()))
  return groups.flatMap((snap) => snap.docs)
}

/** The demo accounts, by the two names the rest of the data knows them by. */
async function demoAccounts() {
  const snap = await col(C.users).where('uid', '>=', 'demo-').where('uid', '<', 'demo.').get()
  return {
    docs: snap.docs,
    ids: snap.docs.map((d) => d.get('id')).filter((id): id is number => typeof id === 'number'),
    uids: snap.docs.map((d) => String(d.get('uid'))),
  }
}

/** Everything the seed left behind, gathered once so counting and clearing agree. */
async function findDemoData() {
  const accounts = await demoAccounts()
  const listings = await where(C.properties, 'hostId', accounts.ids)
  const listingIds = listings.map((d) => d.get('id')).filter((id): id is number => typeof id === 'number')

  const [byListing, byGuest, reviews, blocks, wishlists, promotions, coupons] = await Promise.all([
    where(C.bookings, 'propertyId', listingIds),
    where(C.bookings, 'guestId', accounts.ids),
    where(C.reviews, 'propertyId', listingIds),
    where(C.blocks, 'propertyId', listingIds),
    where(C.wishlists, 'userId', accounts.ids),
    where(C.promotions, 'hostId', accounts.ids),
    Promise.all(DEMO_COUPONS.map((code) => col(C.coupons).doc(code).get())),
  ])

  // A day-use booking of a demo stay by a demo guest answers both queries.
  const bookings = [...new Map([...byListing, ...byGuest].map((d) => [d.ref.path, d])).values()]

  return { accounts, listings, bookings, reviews, blocks, wishlists, promotions, coupons: coupons.filter((d) => d.exists) }
}

const tally = (found: Awaited<ReturnType<typeof findDemoData>>): DemoInventory => ({
  accounts: found.accounts.docs.length,
  listings: found.listings.length,
  bookings: found.bookings.length,
  reviews: found.reviews.length,
  coupons: found.coupons.length,
  promotions: found.promotions.length,
})

/** What is still on the site, for the control centre to show before anyone presses anything. */
export async function demoInventory(): Promise<DemoInventory> {
  return tally(await findDemoData())
}

/** Takes the seed's content off the site. Returns what went, so the panel can say so. */
export async function clearDemoData(): Promise<DemoInventory> {
  const found = await findDemoData()
  const went = tally(found)
  if (isEmpty(went)) return NOTHING

  // Each listing carries its own nights and days underneath it, which only a recursive delete reaches.
  await Promise.all(found.listings.map((d) => firestore.recursiveDelete(d.ref)))

  const writer = firestore.bulkWriter()
  for (const group of [found.bookings, found.reviews, found.blocks, found.wishlists, found.promotions, found.coupons, found.accounts.docs]) {
    for (const doc of group) writer.delete(doc.ref)
  }
  await writer.close()

  // The sign-ins themselves, so the demo phone numbers stop working. A missing one is not a failure.
  await Promise.all(found.accounts.uids.map((uid) => auth.deleteUser(uid).catch(() => {})))

  // The accounts are what the website's demo filter reads; it must not keep hiding by a stale list.
  forgetDemoAccounts()
  return went
}

/**
 * Whether any of the seed's accounts are still here — one indexed read, asked only in the window
 * where the answer changes what a visitor sees. Everything else hangs off these accounts, so their
 * absence is enough to say the site is clean.
 */
export async function demoDataPresent(): Promise<boolean> {
  const snap = await col(C.users).where('uid', '>=', 'demo-').where('uid', '<', 'demo.').limit(1).get()
  return !snap.empty
}
