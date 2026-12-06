import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore'
import { firestore } from './firebase'

// Collection names in one place. Data model: docs/database.md.
export const C = {
  users: 'users',
  properties: 'properties',
  bookings: 'bookings',
  reviews: 'reviews',
  blocks: 'availabilityBlocks',
  wishlists: 'wishlists',
  amenities: 'amenities',
  settings: 'siteSettings',
  pages: 'contentPages',
  messages: 'contactMessages',
  audit: 'auditLog',
  coupons: 'coupons',
  promotions: 'adCampaigns',
  counters: 'counters',
  /** What the platform has emailed or texted, and whether it arrived. */
  notifications: 'notifications',
  /** What has been paid to hosts, and what each payment covered. */
  payouts: 'payouts',
  /** Offers and announcements the control centre writes itself. */
  campaigns: 'campaigns',
  /** Browsers and phones that agreed to receive push notifications. */
  pushSubscriptions: 'pushSubscriptions',
  /** Encrypted integration secrets (Razorpay, mail and SMS). Never listed in the admin Database screen. */
  secrets: 'secrets',
  /** How the server itself is running: the cache counter, and when each scheduled job last ran. */
  serverState: 'serverState',
  /** One per client: their own website — branding, wording, policies and domain. */
  clientSites: 'clientSites',
  /** What each client pays BookYourGetaway for, and until when. */
  subscriptions: 'subscriptions',
  /** Calendars on other platforms that a stay's dates are kept in step with. */
  calendarFeeds: 'calendarFeeds',
  /** Tax invoices and credit notes, written once and never changed. */
  invoices: 'invoices',
  /** A client's own GST registration, which their guests' invoices are raised under. */
  hostTax: 'hostTax',
  /** One document per scope per day of visit counts. Nothing about a person is in them. */
  analyticsDays: 'analyticsDays',
  /** One conversation per guest per stay. Messages hang underneath each one. */
  threads: 'messageThreads',
} as const

export const col = (name: string) => firestore.collection(name)
export const nowISO = () => new Date().toISOString()

/** Nights booked or blocked, one document per date: properties/{id}/nights/{YYYY-MM-DD}. */
export const nightsOf = (propertyId: number) => col(C.properties).doc(String(propertyId)).collection('nights')

/** Day-use bookings per date: properties/{id}/days/{YYYY-MM-DD} = { slots: [{ ref, start, end, holdUntil }] }. */
export const daysOf = (propertyId: number) => col(C.properties).doc(String(propertyId)).collection('days')

/**
 * Next number in a sequence (listings, reviews, users…), so records keep short numeric ids.
 * Pass a transaction to allocate inside it.
 */
export async function nextId(sequence: string, tx?: Transaction): Promise<number> {
  const ref = col(C.counters).doc(sequence)
  if (tx) {
    const snap = await tx.get(ref)
    const value = ((snap.data()?.value as number | undefined) ?? 0) + 1
    tx.set(ref, { value })
    return value
  }
  return firestore.runTransaction((t) => nextId(sequence, t))
}

export const increment = FieldValue.increment
export const serverDelete = FieldValue.delete

/** Reads every doc of a query (fine at this platform's size; see docs/database.md on scaling). */
export async function all<T>(query: FirebaseFirestore.Query): Promise<T[]> {
  return (await query.get()).docs.map((d) => d.data() as T)
}

export type Ref = DocumentReference
export { firestore }
