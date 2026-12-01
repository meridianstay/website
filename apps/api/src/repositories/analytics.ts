import { emptyDay, type AnalyticsScope, type DayCounts, type Device } from '@meridian/shared'
import { FieldValue } from 'firebase-admin/firestore'
import { C, all, col } from '../store/db'

// Collection: analyticsDays/{scope}__{YYYY-MM-DD}.
//
// One document per scope per day, added to by increments rather than read-then-written, so two
// pages loading at the same moment cannot lose a count between them. Nothing identifying a person
// is stored: no address, no name, no visitor id, no path a single person took — only how many.

const docId = (scope: AnalyticsScope, date: string) => `${scope.replace(/:/g, '-')}__${date}`

/**
 * A map key for a path. Firestore is unhappy with a dot in a key, and a path is mostly slashes, so
 * the slashes travel as `~` and come back as slashes — otherwise `/destinations/coorg` would be
 * shown to an admin as `destinations_coorg`, which reads like a bug in the site.
 */
export const encodeKey = (s: string) => {
  if (s === '/') return '_root'
  const cleaned = s.replace(/~/g, '-').replace(/^\//, '').replace(/\//g, '~').replace(/[.#$[\]]/g, '_')
  return cleaned.slice(0, 120) || '_root'
}
export const decodeKey = (s: string) => (s === '_root' ? '/' : `/${s.replace(/~/g, '/')}`)

/** Paths worth counting on their own; everything else is rolled up so one document cannot grow without end. */
const MAX_PATHS = 60
const MAX_SOURCES = 40
const MAX_LISTINGS = 200

export interface VisitWrite {
  scope: AnalyticsScope
  date: string
  path: string
  source: string
  device: Device
  first: boolean
  propertyId?: number
}

export const analyticsRepo = {
  /**
   * Adds one view to a day. `set(..., { merge: true })` with increments creates the document on
   * the first view of the day and adds to it on every one after, in a single write either way.
   */
  async record(v: VisitWrite) {
    const update: Record<string, unknown> = {
      scope: v.scope,
      date: v.date,
      views: FieldValue.increment(1),
      visitors: FieldValue.increment(v.first ? 1 : 0),
      paths: { [encodeKey(v.path)]: FieldValue.increment(1) },
      sources: { [encodeKey(v.source)]: FieldValue.increment(1) },
      devices: { [v.device]: FieldValue.increment(1) },
    }
    if (v.propertyId) update.listings = { [String(v.propertyId)]: FieldValue.increment(1) }
    await col(C.analyticsDays).doc(docId(v.scope, v.date)).set(update, { merge: true })
  },

  /** Every day in a range for one scope, oldest first, with missing days filled in as zeroes. */
  async range(scope: AnalyticsScope, from: string, to: string): Promise<DayCounts[]> {
    const rows = await all<DayCounts & { scope: string }>(
      col(C.analyticsDays).where('scope', '==', scope).where('date', '>=', from).where('date', '<=', to),
    )
    const byDate = new Map(rows.map((r) => [r.date, r]))
    const out: DayCounts[] = []
    for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
      const date = d.toISOString().slice(0, 10)
      const stored = byDate.get(date)
      out.push(stored ? { ...emptyDay(date), ...stored, date } : emptyDay(date))
    }
    return out
  },

  /** Every scope's days in a range, for the control centre's view across all the client sites. */
  async rangeAll(from: string, to: string): Promise<(DayCounts & { scope: string })[]> {
    return all<DayCounts & { scope: string }>(
      col(C.analyticsDays).where('date', '>=', from).where('date', '<=', to),
    )
  },

  /** Whether anything has ever been counted, so a panel can tell "nothing yet" from "nobody came". */
  async everCollected(): Promise<boolean> {
    return !(await col(C.analyticsDays).limit(1).get()).empty
  },

  /** Drops days past the retention the control centre set. Run by the nightly job. */
  async forget(before: string): Promise<number> {
    const snap = await col(C.analyticsDays).where('date', '<', before).limit(400).get()
    await Promise.all(snap.docs.map((d) => d.ref.delete()))
    return snap.size
  },

  /** Trims a day's maps if a burst of odd paths has made one large. Run by the nightly job. */
  async compact(date: string) {
    const snap = await col(C.analyticsDays).where('date', '==', date).get()
    for (const doc of snap.docs) {
      const day = doc.data() as DayCounts
      const trim = (counts: Record<string, number>, keep: number) => {
        const rows = Object.entries(counts ?? {}).sort((a, b) => b[1] - a[1])
        if (rows.length <= keep) return null
        const head = Object.fromEntries(rows.slice(0, keep))
        const tail = rows.slice(keep).reduce((sum, [, n]) => sum + n, 0)
        return { ...head, _other: (head._other ?? 0) + tail }
      }
      const paths = trim(day.paths, MAX_PATHS)
      const sources = trim(day.sources, MAX_SOURCES)
      const listings = trim(day.listings, MAX_LISTINGS)
      // `update` replaces the whole map; a merging `set` would keep every key being trimmed away.
      if (paths || sources || listings) {
        await doc.ref.update({
          ...(paths ? { paths } : {}), ...(sources ? { sources } : {}), ...(listings ? { listings } : {}),
        })
      }
    }
  },
}
