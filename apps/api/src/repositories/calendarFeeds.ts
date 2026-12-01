import type { CalendarFeed } from '@meridian/shared'
import { C, all, col, nowISO } from '../store/db'

// Collection: calendarFeeds/{id} — the other platforms a client's stay is listed on, and where to
// read each one's dates from. The nights those feeds hold are ordinary availability blocks, marked
// with the feed they came from so a later read can replace them.
//
// One other kind of document lives here: `export-{propertyId}`, which holds the secret in the link
// other platforms read OUR dates from. It is not a feed — it has no name, no address and no status
// — so every listing read below leaves it out. It did not, once, and the client's Calendar sync
// page went blank: it was handed a row with no status and had nothing to show for it.

const isFeed = (row: CalendarFeed & { kind?: string }) => row.kind !== 'export' && !!row.id

export const calendarFeedsRepo = {
  async forProperty(propertyId: number): Promise<CalendarFeed[]> {
    const rows = await all<CalendarFeed>(col(C.calendarFeeds).where('propertyId', '==', propertyId))
    return rows.filter(isFeed).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  },

  async forProperties(ids: number[]): Promise<CalendarFeed[]> {
    if (!ids.length) return []
    const rows = await all<CalendarFeed>(col(C.calendarFeeds))
    return rows.filter((f) => ids.includes(f.propertyId) && isFeed(f)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  },

  async find(id: string): Promise<CalendarFeed | null> {
    const snap = await col(C.calendarFeeds).doc(id).get()
    if (!snap.exists) return null
    const row = snap.data() as CalendarFeed & { kind?: string }
    // An export token is not a feed, so it cannot be read, synced or removed as one.
    return isFeed(row) ? row : null
  },

  /** Every feed on the platform, for the nightly read and the control centre's counts. */
  list: async () => (await all<CalendarFeed>(col(C.calendarFeeds))).filter(isFeed),

  async save(feed: CalendarFeed) {
    await col(C.calendarFeeds).doc(feed.id).set(feed)
    return feed
  },

  async update(id: string, patch: Partial<CalendarFeed>) {
    await col(C.calendarFeeds).doc(id).set({ ...patch }, { merge: true })
    return this.find(id)
  },

  async remove(id: string) {
    await col(C.calendarFeeds).doc(id).delete()
  },

  /** The secret in a stay's export link, made once and kept. */
  async exportToken(propertyId: number, make: () => string): Promise<string> {
    const ref = col(C.calendarFeeds).doc(`export-${propertyId}`)
    const existing = (await ref.get()).data() as { token?: string } | undefined
    if (existing?.token) return existing.token
    const token = make()
    await ref.set({ propertyId, token, createdAt: nowISO(), kind: 'export' })
    return token
  },

  async propertyForToken(token: string): Promise<number | null> {
    const snap = await col(C.calendarFeeds).where('token', '==', token).limit(1).get()
    return snap.empty ? null : ((snap.docs[0].data() as { propertyId: number }).propertyId ?? null)
  },
}
