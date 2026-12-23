import type {
  AdminBooking, AdminListing, AdminReview, AdminStats, AdminUser, Amenity, AuditEntry, BookingDetail, ContactMessage,
  DbBrowseResult, DbRow, DbTableSummary, IntegrationStatus, SignInPortal,
  HostBooking, HostCalendar, HostListing, HostReview, HostStats, ListingInput, Me, MyReview, PaymentMethod, PaymentRequest, PaymentSettingsView, Place, PropertyDetail, PropertySummary, SearchQuery,
} from '../api-types'
import type { CurrencySettings } from '../currency'
import type { DepositSettings, DepositView } from '../deposits'
import type { DemoInventory, LaunchSettings } from '../launch'
import type { ListingStatus, UserRole } from '../types'
import type { AnnouncementSettings, ContentPage, PublicSite, SignInSettings, SiteSettings, UploadSettings } from '../content'
import type { CommissionRates, Management } from '../pricing'
import type { AboutPage, AboutStats } from '../about'
import type { HomeBlock, HomeLayout } from '../homepage'
import type { Destination } from '../places'
import type { Coupon } from '../offers'
import type { AdCampaign, AdPlacement, PromotionPlan, PromotionSettings } from '../promotions'
import type { Campaign, CampaignContent } from '../campaigns'
import type { CacheReport, CronRun, ServerReport, ServerSettings, StorageUsage } from '../server'
import type { GstSettings, HostGst, HostRegistration, Invoice } from '../gst'
import type { AdminAnalytics, AnalyticsReport, AnalyticsSettings, VisitBeacon } from '../analytics'
import type { Thread, ThreadSummary } from '../messages'
import type { ClientSite, ClientSiteView, DnsTarget, DomainCheck } from '../clientSite'
import type { ClientPageDesign } from '../clientPage'
import type { ClientPlan, PlanId, Subscription, SubscriptionSettings } from '../subscription'
import type { CalendarFeed, PropertySync, SyncPlatform } from '../calendarSync'

/** A plan as a host sees it: what it costs, and how much room is left over their dates. */
export interface PlanOnOffer extends PromotionPlan {
  slotsLeft: number
}
import type { BottomNavSettings, BrandingSettings, FooterSettings, HeaderSettings } from '../branding'
import type { ThemeSettings } from '../theme'
import type { LanguageSettings } from '../i18n'
import type { TranslationBook } from '../contentText'
import type { DeliveryChannel, EventDefinition, NotificationLogEntry, NotificationSettings } from '../notifications'
import type { BankAccount, Payout, PayoutAccountView, PayoutSettings, PayoutSummary } from '../payouts'

/** The control centre's payout screen: who is owed what, and every payout so far. */
export interface PayoutQueue {
  minimumPayout: number
  holdDays: number
  hosts: { hostId: number; hostName: string; contact: string; due: number; bookings: number; pending: number; accountReady: boolean; account: string }[]
  payouts: Payout[]
}

/** What the Notifications screen shows: the settings, plus which secrets are already saved. */
export interface NotificationsView extends NotificationSettings {
  encryptionReady: boolean
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpSecure: boolean
  smtpPassSet: boolean
  smsKeySet: boolean
  whatsappTokenSet: boolean
  events: EventDefinition[]
}
import { request } from './http'

const qs = (params: object) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '' && value !== null) search.set(key, String(value))
  }
  const s = search.toString()
  return s ? `?${s}` : ''
}

export const api = {
  me: () => request<{ user: Me | null }>('/auth/me'),
  /** Exchanges a Firebase ID token for a BookYourGetaway session on one of the three portals. */
  session: (idToken: string, portal: SignInPortal) => request<{ user: Me }>('/auth/session', { method: 'POST', json: { idToken, portal } }),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  updateMe: (data: { name: string; phone: string }) => request<{ user: Me }>('/me', { method: 'PATCH', json: data }),

  /** Uploads a photo to Firebase Storage and returns its link. */
  upload: (file: File, purpose: 'listing' | 'avatar' | 'brand' | 'content' | 'claim') => {
    const form = new FormData()
    form.append('file', file)
    form.append('purpose', purpose)
    return request<{ url: string }>('/uploads', { method: 'POST', body: form })
  },

  site: (lang?: string) => request<PublicSite>(`/site${qs({ lang })}`),
  /** Which client's website this address is, if any. `slug` previews one before its domain is set up. */
  clientSite: (params: { host?: string; slug?: string } = {}) =>
    request<{ site: ClientSiteView | null; baseDomain: string }>(`/client-site${qs(params)}`),
  /** The homepage layout and the stays for each switched-on "Stays" section. */
  home: (lang?: string) => request<{ layout: HomeLayout; stays: Record<string, PropertySummary[]> }>(`/home${qs({ lang })}`),
  about: (lang?: string) => request<{ page: AboutPage; stats: AboutStats }>(`/about${qs({ lang })}`),
  pages: () => request<{ pages: { slug: string; title: string }[] }>('/pages'),
  page: (slug: string, lang?: string) => request<{ page: ContentPage }>(`/pages/${encodeURIComponent(slug)}${qs({ lang })}`),

  locations: () => request<{ locations: string[] }>('/locations'),
  destinations: () => request<{ destinations: Destination[] }>('/destinations'),
  /** Listings hosts have paid to promote in a place on the site. */
  /** The one offer popup this visitor should see, if any. */
  livePopup: (params: { page: string; installed: boolean; place?: string }) =>
    request<{ popup: { id: number; content: CampaignContent; afterSeconds: number; frequency: 'once' | 'daily' | 'always' } | null }>(
      `/campaigns/popup${qs({ page: params.page, installed: params.installed ? 1 : undefined, place: params.place })}`),
  invoices: (bookingCode: string) => request<{ invoices: Invoice[] }>(`/bookings/${encodeURIComponent(bookingCode)}/invoices`),
  invoice: (number: string) => request<{ invoice: Invoice }>(`/invoices/${number.split('/').map(encodeURIComponent).join('/')}`),

  countCampaign: (id: number, event: 'shown' | 'clicked' | 'dismissed') =>
    request<void>(`/campaigns/${id}/${event}`, { method: 'POST' }),
  pushKey: () => request<{ publicKey: string }>('/push/key'),
  subscribePush: (subscription: unknown, installed: boolean, language: string) =>
    request<void>('/push/subscribe', { method: 'POST', json: { subscription, installed, language } }),
  unsubscribePush: (endpoint: string) => request<void>('/push/unsubscribe', { method: 'POST', json: { endpoint } }),
  promoted: (placement: AdPlacement, params: { where?: string; type?: string; lat?: number; lng?: number } = {}) =>
    request<{ properties: (PropertySummary & { promotionId: number })[] }>(`/promoted${qs({ placement, ...params })}`),
  promotedClick: (promotionId: number) => request<void>(`/promoted/${promotionId}/click`, { method: 'POST' }),
  searchProperties: (query: SearchQuery) => request<{ properties: PropertySummary[] }>(`/properties${qs(query)}`),
  property: (slug: string) => request<{ property: PropertyDetail }>(`/properties/${encodeURIComponent(slug)}`),
  /** Busy hours on a date, for booking day use. */
  propertyDay: (slug: string, date: string) =>
    request<{ date: string; opensAt: string; closesAt: string; busy: { start: string; end: string; reason: string }[] }>(`/properties/${encodeURIComponent(slug)}/day${qs({ date })}`),
  addReview: (slug: string, data: { bookingCode: string; propertyRating: number; serviceRating: number; comment: string }) =>
    request<void>(`/properties/${encodeURIComponent(slug)}/reviews`, { method: 'POST', json: data }),

  createBooking: (data: {
    propertyId: number
    checkIn: string
    checkOut: string
    guests: number
    paymentMethod: PaymentMethod
    contactPhone: string
    contactEmail: string
    specialRequests: string
    kind?: 'stay' | 'dayuse'
    startTime?: string
    hours?: number
    adults?: number
    children?: number
    infants?: number
    pets?: number
    couponCode?: string
  }) => request<{ booking: BookingDetail; payment: PaymentRequest | null }>('/bookings', { method: 'POST', json: data }),
  /** Razorpay Checkout details again, for a checkout that wasn't finished. */
  bookingPayment: (code: string) => request<{ payment: PaymentRequest }>(`/bookings/${encodeURIComponent(code)}/payment`),
  /** Sends Razorpay Checkout's signed result so the server can verify it. */
  confirmPayment: (code: string, result: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
    request<{ booking: BookingDetail }>(`/bookings/${encodeURIComponent(code)}/pay`, { method: 'POST', json: result }),
  /** Checks a coupon code against a booking total before booking. */
  checkCoupon: (code: string, total: number, kind: 'stay' | 'dayuse') =>
    request<{ code: string; discount: number; label: string; description: string }>('/bookings/coupon', { method: 'POST', json: { code, total, kind } }),
  /**
   * One page view, sent and forgotten. `keepalive` lets it finish after the page has gone, and a
   * failure is swallowed: counting must never be the reason a page misbehaves.
   */
  countVisit: (beacon: VisitBeacon) =>
    request<void>('/analytics/collect', { method: 'POST', json: beacon, keepalive: true }).catch(() => undefined),

  myBookings: () => request<{ bookings: BookingDetail[] }>('/bookings'),

  /** Every tax document the guest has been given, newest first, with what it was for. */
  myInvoices: () => request<{
    invoices: (Invoice & { stayTitle: string })[]
    totals: { documents: number; billed: number; credited: number; tax: number }
  }>('/account/invoices'),

  /** Reviews the guest has written. */
  myReviews: () => request<{ reviews: MyReview[] }>('/account/reviews'),

  /** Conversations this person is part of, whether they are the guest or the owner. */
  conversations: () => request<{ threads: ThreadSummary[]; unread: number }>('/messages'),
  conversation: (id: string) => request<{ thread: Thread }>(`/messages/${encodeURIComponent(id)}`),
  /** Writes to a stay's owner, starting the conversation if there is not one yet. */
  askOwner: (propertyId: number, body: string) => request<{ thread: Thread }>('/messages', { method: 'POST', json: { propertyId, body } }),
  reply: (threadId: string, body: string) => request<{ thread: Thread }>('/messages', { method: 'POST', json: { threadId, body } }),
  booking: (code: string) => request<{ booking: BookingDetail }>(`/bookings/${encodeURIComponent(code)}`),
  /** Answer an owner's claim against a damage deposit: accept it, or ask us to look into it. */
  answerDepositClaim: (code: string, accept: boolean, reply = '') =>
    request<{ booking: BookingDetail }>(`/bookings/${code}/deposit-response`, { method: 'POST', json: { accept, reply } }),

  cancelBooking: (code: string) => request<{ booking: BookingDetail }>(`/bookings/${encodeURIComponent(code)}/cancel`, { method: 'POST' }),

  wishlist: () => request<{ properties: PropertySummary[] }>('/wishlist'),
  addToWishlist: (propertyId: number) => request<void>(`/wishlist/${propertyId}`, { method: 'PUT' }),
  removeFromWishlist: (propertyId: number) => request<void>(`/wishlist/${propertyId}`, { method: 'DELETE' }),

  contact: (data: { name: string; email: string; topic: string; message: string }) =>
    request<void>('/contact', { method: 'POST', json: data }),
}

// ─── Host portal ──────────────────────────────────────────────────────────────

export const hostApi = {
  amenities: () => request<{ amenities: Amenity[] }>('/amenities'),
  /** Address search for the listing map (OpenStreetMap, through our API). */
  /** The promotion plans on offer, with slots free over these dates. */
  payouts: () => request<{ account: PayoutAccountView; summary: PayoutSummary; payouts: Payout[] }>('/host/payouts'),
  savePayoutAccount: (value: Partial<BankAccount>) => request<{ account: PayoutAccountView }>('/host/payout-account', { method: 'PUT', json: value }),
  promotionPlans: (startDate: string, days: number) => request<{ plans: PlanOnOffer[] }>(`/host/promotion-plans${qs({ startDate, days })}`),
  places: (q: string, country = 'in') => request<{ places: Place[] }>(`/host/places${qs({ q, country })}`),
  /** The address at a point, after the host drags the pin or uses their location. */
  placeAt: (lat: number, lng: number) => request<{ place: Place | null }>(`/host/places/at${qs({ lat, lng })}`),
  listings: () => request<{ listings: HostListing[] }>('/host/listings'),
  listing: (id: number) => request<{ listing: ListingInput & { id: number; slug: string; status: ListingStatus; rejectionReason: string | null; management: Management } }>(`/host/listings/${id}`),
  createListing: (data: ListingInput) => request<{ id: number }>('/host/listings', { method: 'POST', json: data }),
  updateListing: (id: number, data: ListingInput) => request<void>(`/host/listings/${id}`, { method: 'PUT', json: data }),
  bookings: () => request<{ bookings: HostBooking[] }>('/host/bookings'),
  acceptBooking: (code: string) => request<{ booking: BookingDetail }>(`/host/bookings/${encodeURIComponent(code)}/accept`, { method: 'POST' }),
  declineBooking: (code: string, reason: string) =>
    request<{ booking: BookingDetail }>(`/host/bookings/${encodeURIComponent(code)}/decline`, { method: 'POST', json: { reason } }),
  stats: () => request<HostStats>('/host/stats'),
  calendar: (id: number) => request<HostCalendar>(`/host/listings/${id}/calendar`),
  addBlock: (id: number, data: { checkIn: string; checkOut: string; note: string }) =>
    request<void>(`/host/listings/${id}/blocks`, { method: 'POST', json: data }),
  removeBlock: (id: number, blockId: number) => request<void>(`/host/listings/${id}/blocks/${blockId}`, { method: 'DELETE' }),
  promotions: () => request<{ campaigns: AdCampaign[]; settings: PromotionSettings }>('/host/promotions'),

  subscription: () => request<{
    subscription: Subscription; plans: ClientPlan[]; required: boolean; active: boolean
    entitlements: { ownWebsite: boolean; maxStaysOnSite: number; pageEditor: boolean; customDomain: boolean }
    daysLeft: number | null; renewSoon: boolean; currentPlanId: PlanId | null
  }>('/host/subscription'),
  startSubscription: (planId: PlanId) => request<{
    testMode: boolean; orderId?: string; keyId?: string; amount?: number; planName?: string; renewal?: boolean
  }>('/host/subscription/checkout', { method: 'POST', json: { planId } }),
  confirmSubscription: (value: { orderId: string; paymentId: string; signature: string; planId: PlanId }) =>
    request<{ subscription: Subscription }>('/host/subscription/confirm', { method: 'POST', json: value }),

  /** Every review of this client's stays, with whatever they have already said back. */
  /** Claim against the deposit the platform is holding for a stay that has just ended. */
  claimDeposit: (code: string, claim: { amount: number; reason: string; photos: string[] }) =>
    request<{ deposit: DepositView }>(`/host/bookings/${code}/deposit-claim`, { method: 'POST', json: claim }),

  reviews: () => request<{ reviews: HostReview[] }>('/host/reviews'),
  /** Writes the owner's answer under one review. An empty reply takes it down. */
  replyToReview: (id: number, reply: string) =>
    request<{ reviews: HostReview[] }>(`/host/reviews/${id}/reply`, { method: 'PUT', json: { reply } }),

  calendarSync: () => request<{ stays: PropertySync[] }>('/host/calendar-sync'),
  addCalendar: (value: { propertyId: number; platform: SyncPlatform; url: string; name: string }) =>
    request<{ feed: CalendarFeed }>('/host/calendar-sync', { method: 'POST', json: value }),
  syncCalendar: (id: string) => request<{ feed: CalendarFeed }>(`/host/calendar-sync/${id}/sync`, { method: 'POST' }),
  removeCalendar: (id: string) => request<void>(`/host/calendar-sync/${id}`, { method: 'DELETE' }),

  /** This client's own visits, listings, bookings and payments over the last `days`. */
  analytics: (days = 30) => request<AnalyticsReport>(`/host/analytics${qs({ days })}`),

  invoices: () => request<{
    invoices: Invoice[]; registration: HostGst; raisedByPlatform: number
    totals: { count: number; taxable: number; tax: number; total: number }
  }>('/host/invoices'),
  saveGst: (value: Partial<HostGst>) => request<{ registration: HostGst }>('/host/gst', { method: 'PUT', json: value }),

  website: () => request<{
    site: ClientSite; baseDomain: string; dns: DnsTarget
    stays: { id: number; title: string; location: string; status: string }[]
    entitlements: { ownWebsite: boolean; maxStaysOnSite: number; pageEditor: boolean; customDomain: boolean }
  }>('/host/website'),
  saveWebsite: (value: Partial<ClientSite['content']>) => request<{ site: ClientSite }>('/host/website', { method: 'PUT', json: value }),
  submitWebsite: () => request<{ site: ClientSite }>('/host/website/submit', { method: 'POST' }),
  saveWebsiteDesign: (design: ClientPageDesign) => request<{ site: ClientSite }>('/host/website/design', { method: 'PUT', json: { design } }),
  resetWebsiteDesign: () => request<{ site: ClientSite }>('/host/website/design/reset', { method: 'POST' }),
  saveWebsiteDomain: (domain: string) => request<{ site: ClientSite }>('/host/website/domain', { method: 'PUT', json: { domain } }),
  checkWebsiteDomain: () => request<{ check: DomainCheck; site: ClientSite }>('/host/website/domain/check', { method: 'POST' }),
  createPromotion: (data: { propertyId: number; planId: string; startDate: string; days: number }) =>
    request<{ campaign: AdCampaign; payment: PaymentRequest | null }>('/host/promotions', { method: 'POST', json: data }),
  payPromotion: (id: number, result: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
    request<{ campaign: AdCampaign }>(`/host/promotions/${id}/pay`, { method: 'POST', json: result }),
  cancelPromotion: (id: number) => request<{ campaign: AdCampaign }>(`/host/promotions/${id}/cancel`, { method: 'POST' }),
  pause: (id: number) => request<void>(`/host/listings/${id}/pause`, { method: 'POST' }),
  relist: (id: number) => request<void>(`/host/listings/${id}/relist`, { method: 'POST' }),
}

// ─── Admin panel ──────────────────────────────────────────────────────────────

/** One booking in full, with the people on both sides of it. */
export interface AdminBookingDetail {
  booking: AdminBooking
  guest: { id: number; name: string; email: string | null; phone: string | null; createdAt: string } | null
  host: { id: number; name: string; email: string | null; phone: string | null } | null
  property: { id: number; slug: string; title: string; address: string; city: string; region: string } | null
  timeline: { confirmedAt: string | null; cancelledAt: string | null; decidedAt: string | null; paymentId: string | null }
}

/** Everything the control centre shows about one person on their own page. */
export interface AdminUserDetail {
  user: Me & { suspended: boolean }
  listings: HostListing[]
  bookings: { asGuest: BookingDetail[]; asHost: HostBooking[] }
  spent: number
  subscription: {
    planId: string | null; status: string; expiresAt: string | null
    active: boolean; daysLeft: number | null; planName: string | null; paid: number
  } | null
  site: {
    businessName: string; slug: string; status: ClientSite['status']
    domain: ClientSite['domain']; published: boolean; updatedAt: string
  } | null
}

/** How much of each log Housekeeping would clear right now. */
export interface HousekeepingPending {
  audit: number
  notifications: number
}

export const adminApi = {
  stats: () => request<AdminStats>('/admin/stats'),
  listings: (params: { status?: ListingStatus; q?: string } = {}) => request<{ listings: AdminListing[] }>(`/admin/listings${qs(params)}`),
  approve: (id: number) => request<void>(`/admin/listings/${id}/approve`, { method: 'POST' }),
  reject: (id: number, reason: string) => request<void>(`/admin/listings/${id}/reject`, { method: 'POST', json: { reason } }),
  feature: (id: number, rank: number | null) => request<void>(`/admin/listings/${id}/feature`, { method: 'POST', json: { rank } }),

  setAssured: (id: number, assured: boolean) => request<void>(`/admin/listings/${id}/assured`, { method: 'POST', json: { assured } }),
  setManagement: (id: number, management: Management) => request<void>(`/admin/listings/${id}/management`, { method: 'POST', json: { management } }),
  bookings: (params: { q?: string; status?: string } = {}) => request<{ bookings: AdminBooking[] }>(`/admin/bookings${qs(params)}`),
  cancelBooking: (code: string) => request<void>(`/admin/bookings/${encodeURIComponent(code)}/cancel`, { method: 'POST' }),
  retryRefund: (code: string) => request<void>(`/admin/bookings/${encodeURIComponent(code)}/refund`, { method: 'POST' }),

  users: (params: { q?: string; role?: UserRole } = {}) => request<{ users: AdminUser[] }>(`/admin/users${qs(params)}`),
  updateUser: (id: number, data: { role?: UserRole; suspended?: boolean }) => request<void>(`/admin/users/${id}`, { method: 'PATCH', json: data }),

  reviews: (q?: string) => request<{ reviews: AdminReview[] }>(`/admin/reviews${qs({ q })}`),

  /** The marketplace's own numbers, plus every client ranked beside it, and the SEO picture. */
  analytics: (days = 30) => request<AdminAnalytics>(`/admin/analytics${qs({ days })}`),
  /** Every conversation on the platform, for oversight. */
  conversations: () => request<{ threads: ThreadSummary[] }>('/admin/conversations'),

  /** Sends a payout through RazorpayX instead of by hand. */
  sendPayout: (id: number) => request<{ payout: Payout }>(`/admin/payouts/${id}/send`, { method: 'POST' }),
  /** Asks the bank what became of the payouts already sent. */
  reconcilePayouts: () => request<{ checked: number; paid: number; failed: number }>('/admin/payouts/reconcile', { method: 'POST' }),
  hideReview: (id: number) => request<void>(`/admin/reviews/${id}/hide`, { method: 'POST' }),
  restoreReview: (id: number) => request<void>(`/admin/reviews/${id}/restore`, { method: 'POST' }),

  messages: (status?: string) => request<{ messages: ContactMessage[] }>(`/admin/messages${qs({ status })}`),
  setMessageStatus: (id: number, status: 'new' | 'read' | 'closed') => request<void>(`/admin/messages/${id}`, { method: 'PATCH', json: { status } }),

  settings: () => request<SiteSettings>('/admin/settings'),

  /** Guide prices in other currencies: which are offered, the margin, and the exchange rates. */
  /** Deposit claims waiting for our team: the guest disputed them, or never answered. */
  deposits: () => request<{ deposits: (HostBooking & { hostName: string })[] }>('/admin/deposits'),
  settleDeposit: (code: string, awarded: number, note: string) =>
    request<{ booking: HostBooking }>(`/admin/deposits/${code}/settle`, { method: 'POST', json: { awarded, note } }),

  currency: () => request<{ currency: CurrencySettings }>('/admin/currency'),
  saveCurrency: (value: Partial<CurrencySettings>) =>
    request<{ currency: CurrencySettings }>('/admin/currency', { method: 'PUT', json: value }),
  /** Fetches today's rates now rather than waiting for the nightly run. */
  refreshRates: () => request<{ updated: boolean; source: 'live' | 'fallback'; detail: string; currency: CurrencySettings }>(
    '/admin/currency/refresh', { method: 'POST' }),
  useFallbackRates: () => request<{ currency: CurrencySettings }>('/admin/currency/fallback', { method: 'POST' }),
  /*
   * There is deliberately no `saveHomepage` here. The `homepage` setting is a legacy bridge: its
   * hero wording seeds the builder's first slide for a site that has never saved a layout
   * (`withHomeDefaults`), and once one is saved those fields render nowhere. A screen that wrote to
   * them would appear to work and change nothing. Edit the hero through `saveHomeLayout`.
   */
  saveAnnouncement: (value: AnnouncementSettings) => request<void>('/admin/settings/announcement', { method: 'PUT', json: value }),
  saveSignIn: (value: SignInSettings) => request<void>('/admin/settings/signIn', { method: 'PUT', json: value }),
  saveUploads: (value: UploadSettings) => request<void>('/admin/settings/uploads', { method: 'PUT', json: value }),
  saveDeposits: (value: DepositSettings) => request<void>('/admin/settings/deposits', { method: 'PUT', json: value }),
  saveLaunch: (value: LaunchSettings) => request<void>('/admin/settings/launch', { method: 'PUT', json: value }),
  saveAnalytics: (value: AnalyticsSettings) => request<void>('/admin/settings/analytics', { method: 'PUT', json: value }),
  saveGst: (value: GstSettings) => request<void>('/admin/settings/gst', { method: 'PUT', json: value }),
  saveCommission: (value: CommissionRates) => request<void>('/admin/settings/commission', { method: 'PUT', json: value }),
  integrations: () => request<IntegrationStatus>('/admin/integrations'),
  payments: () => request<PaymentSettingsView>('/admin/payments'),
  /** Blank secrets keep the saved ones. */
  savePayments: (value: { enabled: boolean; keyId: string; keySecret?: string; webhookSecret?: string; clearWebhookSecret?: boolean; payoutAccountNumber?: string }) =>
    request<PaymentSettingsView>('/admin/payments', { method: 'PUT', json: value }),
  testPayments: () => request<{ ok: boolean; mode: string }>('/admin/payments/test', { method: 'POST' }),
  demo: () => request<{ resetAllowed: boolean; found: DemoInventory }>('/admin/demo'),
  clearDemoData: () => request<{ removed: DemoInventory }>('/admin/demo/clear', { method: 'POST' }),
  resetDemo: () => request<void>('/admin/demo/reset', { method: 'POST' }),
  homepage: () => request<{ layout: HomeLayout }>('/admin/homepage'),
  saveHomeLayout: (layout: HomeLayout) => request<{ layout: HomeLayout }>('/admin/homepage', { method: 'PUT', json: layout }),
  previewStays: (block: HomeBlock) => request<{ properties: PropertySummary[] }>('/admin/homepage/preview', { method: 'POST', json: block }),
  about: () => request<{ page: AboutPage; stats: AboutStats }>('/admin/about'),
  saveAbout: (page: AboutPage) => request<{ page: AboutPage }>('/admin/about', { method: 'PUT', json: page }),
  saveBranding: (value: BrandingSettings) => request<{ branding: BrandingSettings }>('/admin/branding', { method: 'PUT', json: value }),
  translations: () => request<{ translations: TranslationBook }>('/admin/translations'),
  saveTranslations: (value: TranslationBook) => request<{ translations: TranslationBook }>('/admin/translations', { method: 'PUT', json: value }),
  saveLanguages: (value: LanguageSettings) => request<{ languages: LanguageSettings }>('/admin/languages', { method: 'PUT', json: value }),
  saveTheme: (value: ThemeSettings) => request<{ theme: ThemeSettings }>('/admin/theme', { method: 'PUT', json: value }),
  saveHeader: (value: HeaderSettings) => request<{ header: HeaderSettings }>('/admin/header', { method: 'PUT', json: value }),
  campaigns: () => request<{ campaigns: Campaign[]; push: { ready: boolean; publicKey: string; subscribers: number; encryptionReady: boolean } }>('/admin/campaigns'),
  createCampaign: (value: Partial<Campaign>) => request<{ campaign: Campaign }>('/admin/campaigns', { method: 'POST', json: value }),
  updateCampaign: (id: number, value: Partial<Campaign>) => request<{ campaign: Campaign }>(`/admin/campaigns/${id}`, { method: 'PUT', json: value }),
  publishCampaign: (id: number) => request<{ campaign: Campaign }>(`/admin/campaigns/${id}/publish`, { method: 'POST' }),
  stopCampaign: (id: number) => request<{ campaign: Campaign }>(`/admin/campaigns/${id}/stop`, { method: 'POST' }),
  deleteCampaign: (id: number) => request<void>(`/admin/campaigns/${id}`, { method: 'DELETE' }),
  pushCampaign: (id: number) => request<{ sent: number; failed: number; skipped: string }>(`/admin/campaigns/${id}/push`, { method: 'POST' }),
  createPushKeys: () => request<{ publicKey: string }>('/admin/push/keys', { method: 'POST' }),
  testPush: () => request<{ sentTo: number }>('/admin/push/test', { method: 'POST' }),
  payoutQueue: (status?: string) => request<PayoutQueue>(`/admin/payouts${qs({ status })}`),
  createPayout: (hostId: number) => request<{ payout: Payout }>('/admin/payouts', { method: 'POST', json: { hostId } }),
  markPayoutPaid: (id: number, reference: string, note = '') => request<{ payout: Payout }>(`/admin/payouts/${id}/paid`, { method: 'POST', json: { reference, note } }),
  markPayoutFailed: (id: number, note: string) => request<{ payout: Payout }>(`/admin/payouts/${id}/failed`, { method: 'POST', json: { note } }),
  hostBankAccount: (hostId: number) => request<{ account: { holder: string; accountNumber: string; ifsc: string; bankName: string } }>(`/admin/payouts/account/${hostId}`),
  notifications: () => request<NotificationsView>('/admin/notifications'),
  saveNotifications: (value: NotificationSettings) => request<{ notifications: NotificationSettings }>('/admin/notifications', { method: 'PUT', json: value }),
  /** Blank secrets keep the saved ones. */
  saveMailCredentials: (value: { smtpHost: string; smtpPort: number; smtpUser: string; smtpPass?: string; smtpSecure: boolean; smsKey?: string; smsSecret?: string; whatsappToken?: string }) =>
    request<NotificationsView>('/admin/notifications/credentials', { method: 'PUT', json: value }),
  testNotification: (channel: DeliveryChannel) => request<{ sentTo: string }>('/admin/notifications/test', { method: 'POST', json: { channel } }),
  notificationLog: (filter: { event?: string; status?: string } = {}) =>
    request<{ entries: NotificationLogEntry[] }>(`/admin/notifications/log${qs(filter)}`),
  saveBottomNav: (value: BottomNavSettings) => request<{ bottomNav: BottomNavSettings }>('/admin/bottom-nav', { method: 'PUT', json: value }),
  saveFooter: (value: FooterSettings) => request<{ footer: FooterSettings }>('/admin/footer', { method: 'PUT', json: value }),
  pages: () => request<{ pages: ContentPage[] }>('/admin/pages'),
  savePage: (page: ContentPage) => request<void>(`/admin/pages/${encodeURIComponent(page.slug)}`, { method: 'PUT', json: page }),
  deletePage: (slug: string) => request<void>(`/admin/pages/${encodeURIComponent(slug)}`, { method: 'DELETE' }),

  promotions: (status?: string) => request<{ campaigns: AdCampaign[] }>(`/admin/promotions${qs({ status })}`),
  approvePromotion: (id: number) => request<{ campaign: AdCampaign }>(`/admin/promotions/${id}/approve`, { method: 'POST' }),
  rejectPromotion: (id: number, reason: string) => request<{ campaign: AdCampaign }>(`/admin/promotions/${id}/reject`, { method: 'POST', json: { reason } }),
  savePayoutSettings: (value: PayoutSettings) => request<void>('/admin/settings/payouts', { method: 'PUT', json: value }),
  savePromotionSettings: (value: PromotionSettings) => request<void>('/admin/settings/promotions', { method: 'PUT', json: value }),
  coupons: () => request<{ coupons: Coupon[] }>('/admin/coupons'),
  createCoupon: (coupon: Coupon) => request<{ coupon: Coupon }>('/admin/coupons', { method: 'POST', json: coupon }),
  updateCoupon: (code: string, coupon: Coupon) => request<{ coupon: Coupon }>(`/admin/coupons/${encodeURIComponent(code)}`, { method: 'PUT', json: coupon }),
  deleteCoupon: (code: string) => request<void>(`/admin/coupons/${encodeURIComponent(code)}`, { method: 'DELETE' }),

  audit: () => request<{ entries: AuditEntry[] }>('/admin/audit'),

  subscriptions: () => request<{
    subscriptions: (Subscription & { hostName: string; hostEmail: string; active: boolean; daysLeft: number | null })[]
    plans: ClientPlan[]; required: boolean
  }>('/admin/subscriptions'),
  grantSubscription: (hostId: number, planId: PlanId, note = '') =>
    request<{ subscription: Subscription }>(`/admin/subscriptions/${hostId}/grant`, { method: 'POST', json: { planId, note } }),
  cancelSubscription: (hostId: number) => request<{ subscription: Subscription }>(`/admin/subscriptions/${hostId}/cancel`, { method: 'POST' }),
  saveSubscriptionSettings: (value: SubscriptionSettings) => request<void>('/admin/settings/subscriptions', { method: 'PUT', json: value }),

  user: (id: number) => request<AdminUserDetail>(`/admin/users/${id}`),
  booking: (code: string) => request<AdminBookingDetail>(`/admin/bookings/${encodeURIComponent(code)}`),

  hostRegistrations: () => request<{ registrations: HostRegistration[] }>('/admin/invoices/registrations'),
  verifyHostGst: (hostId: number, verified: boolean) =>
    request<{ registration: HostGst }>(`/admin/invoices/host/${hostId}/verify`, { method: 'POST', json: { verified } }),
  invoiceRegister: (params: { year?: string; month?: string } = {}) =>
    request<{ invoices: Invoice[]; ready: boolean; totals: { count: number; credits: number; taxable: number; cgst: number; sgst: number; igst: number; total: number } }>(`/admin/invoices${qs(params)}`),

  clientSites: () => request<{ sites: ClientSite[]; baseDomain: string }>('/admin/client-sites'),
  approveClientSite: (hostId: number) => request<{ site: ClientSite }>(`/admin/client-sites/${hostId}/approve`, { method: 'POST' }),
  rejectClientSite: (hostId: number, reason: string) => request<{ site: ClientSite }>(`/admin/client-sites/${hostId}/reject`, { method: 'POST', json: { reason } }),
  unpublishClientSite: (hostId: number) => request<{ site: ClientSite }>(`/admin/client-sites/${hostId}/unpublish`, { method: 'POST' }),
  checkClientDomain: (hostId: number) => request<{ check: DomainCheck; site: ClientSite }>(`/admin/client-sites/${hostId}/domain/check`, { method: 'POST' }),
  setClientDomain: (hostId: number, status: string, note = '') =>
    request<{ site: ClientSite }>(`/admin/client-sites/${hostId}/domain`, { method: 'PUT', json: { status, note } }),

  /** The Server page: runtime, environment, caches, collection sizes and scheduled jobs. */
  server: () => request<ServerReport & { pending: HousekeepingPending }>('/admin/server'),
  saveServerSettings: (value: ServerSettings) => request<{ settings: ServerSettings }>('/admin/server/settings', { method: 'PUT', json: value }),
  clearCache: (group?: string) => request<{ cache: CacheReport }>('/admin/server/cache/clear', { method: 'POST', json: { group } }),
  measureStorage: () => request<{ storage: StorageUsage }>('/admin/server/storage', { method: 'POST' }),
  housekeeping: (what: 'all' | 'audit' | 'notifications') =>
    request<{ deleted: Record<string, number>; pending: HousekeepingPending }>('/admin/server/housekeeping', { method: 'POST', json: { what } }),
  runJob: (name: string) => request<{ run: CronRun }>(`/admin/server/jobs/${encodeURIComponent(name)}`, { method: 'POST' }),


  dbTables: () => request<{ tables: DbTableSummary[] }>('/admin/db/tables'),
  dbBrowse: (table: string, params: { page?: number; pageSize?: number; q?: string; sort?: string; dir?: 'asc' | 'desc' } = {}) =>
    request<DbBrowseResult>(`/admin/db/tables/${encodeURIComponent(table)}${qs(params)}`),
  dbUpdate: (table: string, key: DbRow, changes: DbRow) =>
    request<{ row: DbRow }>(`/admin/db/tables/${encodeURIComponent(table)}/rows`, { method: 'PATCH', json: { key, changes } }),
  dbInsert: (table: string, values: DbRow) =>
    request<{ row: DbRow }>(`/admin/db/tables/${encodeURIComponent(table)}/rows`, { method: 'POST', json: values }),
  dbDelete: (table: string, key: DbRow) =>
    request<void>(`/admin/db/tables/${encodeURIComponent(table)}/rows${qs({ key: JSON.stringify(key) })}`, { method: 'DELETE' }),
}
