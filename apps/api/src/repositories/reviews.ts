import type { HostReview, MyReview, RatingBreakdown, Review } from '@meridian/shared'
import { C, all, col, firestore, nextId, nowISO } from '../store/db'
import { propertiesRepo, type PropertyDoc } from './properties'

// Collection: reviews/{id}. Hidden reviews stay stored but aren't shown or counted.

export interface ReviewDoc {
  id: number; propertyId: number; userId: number | null; bookingCode: string | null; authorName: string
  rating: number; comment: string; createdAt: string; hiddenAt: string | null
  /** 1–5 each; null on reviews written before separate ratings. `rating` is their average. */
  propertyRating?: number | null; serviceRating?: number | null
  /** The owner's answer. Absent on reviews written before owners could reply. */
  reply?: string | null; repliedAt?: string | null
}

const toReview = (r: ReviewDoc): Review => ({
  id: r.id, authorName: r.authorName, rating: r.rating, propertyRating: r.propertyRating ?? null, serviceRating: r.serviceRating ?? null,
  comment: r.comment, createdAt: r.createdAt, reply: r.reply || null, repliedAt: r.repliedAt ?? null,
})

export interface AdminReview extends Review { hidden: boolean; property: { slug: string; title: string } }


export const reviewsRepo = {
  async visibleForProperty(propertyId: number, limit = 30) {
    const rows = await all<ReviewDoc>(col(C.reviews).where('propertyId', '==', propertyId))
    return rows.filter((r) => !r.hiddenAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map(toReview)
  },

  /** Star counts and average property and service ratings over every visible review. */
  async breakdown(propertyId: number): Promise<RatingBreakdown> {
    const rows = (await all<ReviewDoc>(col(C.reviews).where('propertyId', '==', propertyId))).filter((r) => !r.hiddenAt)
    const stars: RatingBreakdown['stars'] = [0, 0, 0, 0, 0]
    for (const r of rows) stars[5 - Math.min(5, Math.max(1, Math.round(r.rating)))]++
    const avg = (vals: number[]) => (vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null)
    return {
      count: rows.length, stars,
      property: avg(rows.map((r) => r.propertyRating).filter((v): v is number => typeof v === 'number')),
      service: avg(rows.map((r) => r.serviceRating).filter((v): v is number => typeof v === 'number')),
    }
  },

  /** Adds a review for a booking, marks the booking reviewed and updates the rating, atomically. */
  async addForBooking(input: { propertyId: number; userId: number; bookingCode: string; authorName: string; rating: number; propertyRating: number; serviceRating: number; comment: string }) {
    await firestore.runTransaction(async (tx) => {
      const bookingRef = col(C.bookings).doc(input.bookingCode)
      const [booking, property] = await Promise.all([tx.get(bookingRef), propertiesRepo.get(input.propertyId, tx)])
      if (!booking.exists || booking.data()!.reviewed || !property) throw new Error('not reviewable')
      const id = await nextId('reviews', tx)
      tx.set(col(C.reviews).doc(String(id)), { ...input, id, createdAt: nowISO(), hiddenAt: null } satisfies ReviewDoc)
      tx.update(bookingRef, { reviewed: true })
      propertiesRepo.adjustRating(tx, property, input.rating, 1)
    })
  },

  /** Hides or restores a review and adjusts the rating. Returns false if nothing changed. */
  async setHidden(id: number, hidden: boolean) {
    return firestore.runTransaction(async (tx) => {
      const ref = col(C.reviews).doc(String(id))
      const r = (await tx.get(ref)).data() as ReviewDoc | undefined
      if (!r || !!r.hiddenAt === hidden) return false
      const property = (await propertiesRepo.get(r.propertyId, tx)) as PropertyDoc
      tx.update(ref, { hiddenAt: hidden ? nowISO() : null })
      propertiesRepo.adjustRating(tx, property, r.rating, hidden ? -1 : 1)
      return true
    })
  },

  /** Everything one guest has written, newest first — their own page of reviews. */
  async byAuthor(userId: number): Promise<MyReview[]> {
    const rows = await all<ReviewDoc>(col(C.reviews).where('userId', '==', userId))
    if (!rows.length) return []
    const properties = await all<PropertyDoc>(col(C.properties))
    const byId = new Map(properties.map((p) => [p.id, p]))
    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => {
        const p = byId.get(r.propertyId)
        return {
          ...toReview(r),
          hidden: !!r.hiddenAt,
          bookingCode: r.bookingCode,
          property: {
            slug: p?.slug ?? '',
            title: p?.title ?? 'Listing no longer available',
            location: p ? `${p.city}, ${p.region}` : '',
            image: p?.coverImageUrl ?? '',
          },
        }
      })
  },

  /** Every visible review of the stays this owner runs, newest first — their own Reviews page. */
  async forHost(propertyIds: number[]): Promise<HostReview[]> {
    if (!propertyIds.length) return []
    const owned = new Set(propertyIds)
    const [rows, properties] = await Promise.all([all<ReviewDoc>(col(C.reviews)), all<PropertyDoc>(col(C.properties))])
    const byId = new Map(properties.map((p) => [p.id, p]))
    return rows
      .filter((r) => !r.hiddenAt && owned.has(r.propertyId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        ...toReview(r),
        propertyId: r.propertyId,
        property: { slug: byId.get(r.propertyId)?.slug ?? '', title: byId.get(r.propertyId)?.title ?? 'Deleted listing' },
      }))
  },

  async get(id: number) {
    const doc = await col(C.reviews).doc(String(id)).get()
    return doc.exists ? (doc.data() as ReviewDoc) : null
  },

  /** Writes or clears the owner's answer. An empty reply removes it. */
  async setReply(id: number, reply: string) {
    await col(C.reviews).doc(String(id)).update({ reply: reply || null, repliedAt: reply ? nowISO() : null })
  },

  async listForAdmin(q: string | null): Promise<AdminReview[]> {
    const [rows, properties] = await Promise.all([all<ReviewDoc>(col(C.reviews)), all<PropertyDoc>(col(C.properties))])
    const byId = new Map(properties.map((p) => [p.id, p]))
    const s = q?.toLowerCase()
    return rows
      .filter((r) => !s || [r.comment, r.authorName, byId.get(r.propertyId)?.title].some((v) => v?.toLowerCase().includes(s)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 300)
      .map((r) => ({ ...toReview(r), hidden: !!r.hiddenAt, property: { slug: byId.get(r.propertyId)?.slug ?? '', title: byId.get(r.propertyId)?.title ?? 'Deleted listing' } }))
  },
}
