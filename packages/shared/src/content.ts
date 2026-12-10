import { defaultBottomNav, defaultBranding, defaultFooter, defaultHeader, type BottomNavSettings, type BrandingSettings, type FooterSettings, type HeaderSettings } from './branding'
import { defaultPromotions, type PromotionSettings } from './promotions'
import { defaultCommission, type CommissionRates } from './pricing'
import { defaultTheme, type ThemeSettings } from './theme'
import { defaultLanguages, type LanguageSettings } from './i18n'
import { defaultNotifications, type NotificationSettings } from './notifications'
import { defaultPayouts, type PayoutSettings } from './payouts'
import { defaultServerSettings, type ServerSettings } from './server'
import { defaultSubscriptionSettings, type SubscriptionSettings } from './subscription'
import { defaultGstSettings, type GstSettings } from './gst'
import { defaultAnalytics, type AnalyticsSettings } from './analytics'
import { defaultCurrencySettings, type CurrencySettings } from './currency'
import { defaultDepositSettings, type DepositSettings } from './deposits'
// Default website content. The API copies it into the database on first start; after that
// the admin control center edits it. Legal pages start as drafts for a lawyer to review.

export interface PageSection {
  heading: string
  body: string[]
}

export interface ContentPage {
  slug: string
  title: string
  intro: string
  draft: boolean
  sections: PageSection[]
  published?: boolean
  updatedAt?: string
}

export interface HomepageSettings {
  heroBadge: string
  heroTitle: string
  heroHighlight: string
  heroSubtitle: string
  featuredTitle: string
  featuredSubtitle: string
}

export interface AnnouncementSettings {
  enabled: boolean
  text: string
  linkLabel: string
  linkUrl: string
}

/** Which Firebase sign-in methods the website and host login offer. The admin login always allows both. */
export interface SignInSettings {
  google: boolean
  phone: boolean
}

export interface UploadSettings {  /** Largest photo a host may choose, in MB. It is cropped and shrunk in the browser before upload. */
  maxMb: number
}

export interface SiteSettings {
  homepage: HomepageSettings
  announcement: AnnouncementSettings
  signIn: SignInSettings
  uploads: UploadSettings
  /** BookYourGetaway's commission by management type, and the convenience fee kept on a cancellation. */
  commission: CommissionRates
  /** Paid promotions hosts can buy (daily rates in ₹). */
  promotions: PromotionSettings
  /** Logos and names, per app. */
  /** When host earnings become payable, and how often you send them. */
  payouts: PayoutSettings
  /** What the platform emails and texts, and which gateway it uses. */
  notifications: NotificationSettings
  /** Which languages the picker offers, and what a new visitor gets. */
  languages: LanguageSettings
  /**
   * Guide prices in a visitor's own currency. Every figure is still stored, charged, invoiced and
   * paid out in rupees; this only changes what a guest reads while deciding.
   */
  currency: CurrencySettings
  /**
   * Damage deposits taken online and held by the platform rather than in cash at the door. Public,
   * because the website has to tell a guest what will be taken before they pay.
   */
  deposits: DepositSettings
  /** The colour palette every app uses. */
  theme: ThemeSettings
  branding: BrandingSettings
  /** The bar along the bottom on phones and tablets. */
  bottomNav: BottomNavSettings
  /** The website's header and footer. */
  header: HeaderSettings
  footer: FooterSettings
  /** How the API caches and how long the logs are kept. Nothing a visitor ever sees. */
  server: ServerSettings
  /** What clients pay to be here, and what each plan lets them do. */
  subscriptions: SubscriptionSettings
  /** Tax registration and rates, for the invoices guests are given. */
  gst: GstSettings
  /**
   * Visit counting, and the Google and Meta tags. Public on purpose: the page needs the ids to
   * load those tags, and a measurement id is in the page source of every site that uses one.
   */
  analytics: AnalyticsSettings
}

export const defaultSiteSettings: SiteSettings = {
  homepage: {
    heroBadge: 'Curated Eco-Stays & Luxury Escapes',
    heroTitle: 'Find your peaceful sanctuary in',
    heroHighlight: 'Nature',
    heroSubtitle: 'Discover handpicked farmstays, secluded forest cottages, scenic resorts, and luxury pool villas for your next unforgettable getaway.',
    featuredTitle: 'Featured Getaways',
    featuredSubtitle: 'Most loved by families and nature seekers this month',
  },
  announcement: {
    enabled: false,
    text: 'BookYourGetaway is in testing: bookings are confirmed without taking payment.',
    linkLabel: 'Learn more',
    linkUrl: '/help',
  },
  signIn: { google: true, phone: true },
  uploads: { maxMb: 5 },
  commission: { ...defaultCommission },
  promotions: { ...defaultPromotions },
  payouts: { ...defaultPayouts },
  notifications: structuredClone(defaultNotifications),
  languages: structuredClone(defaultLanguages),
  currency: structuredClone(defaultCurrencySettings),
  deposits: structuredClone(defaultDepositSettings),
  theme: { ...defaultTheme },
  branding: structuredClone(defaultBranding),
  bottomNav: structuredClone(defaultBottomNav),
  header: structuredClone(defaultHeader),
  footer: structuredClone(defaultFooter),
  server: structuredClone(defaultServerSettings),
  subscriptions: structuredClone(defaultSubscriptionSettings),
  gst: structuredClone(defaultGstSettings),
  analytics: { ...defaultAnalytics },
}

type DefaultPage = Omit<ContentPage, 'slug' | 'draft'> & { draft?: boolean }

const pages: Record<string, DefaultPage> = {
  'how-it-works': {
    title: 'How BookYourGetaway works',
    intro: 'BookYourGetaway connects travellers with independent hosts of farmstays, private rooms, cottages, resorts and villas.',
    sections: [
      { heading: 'For guests', body: ['Search by destination, dates and number of guests. Only stays that are free on your dates are shown.', 'Open a stay to see photos, amenities, the location and reviews from guests who stayed there. Pick your dates and reserve.', 'After booking, your trip appears under Trips in your account, where you can also cancel if your plans change.'] },
      { heading: 'For hosts', body: ['Anyone with an account can list a property. Add photos, a description, amenities, a nightly price and the location.', 'Our team reviews every new listing, and every edit, before it goes live. You’ll see the status in your host dashboard.', 'Bookings and earnings for your listings appear in the host portal as soon as a guest books.'] },
      { heading: 'Reviews you can trust', body: ['Only guests who completed a stay can review it, and only once per booking.'] },
    ],
  },
  newsroom: {
    title: 'Newsroom & Press',
    intro: 'BookYourGetaway is an early-stage platform for nature-first stays.',
    sections: [{ heading: 'Press enquiries', body: ['For interviews, images or information about BookYourGetaway, send us a message using the contact form and choose the “Press” topic. We reply within two working days.'] }],
  },
  sustainability: {
    title: 'Eco-Sustainability',
    intro: 'Many of our hosts farm, conserve water and run on renewable energy. We want travel to support that.',
    sections: [
      { heading: 'What we look for', body: ['Stays that work with their surroundings: organic farms, solar power, rainwater harvesting, local food and local staff.'] },
      { heading: 'Travelling lightly', body: ['Choose longer stays over many short trips, travel by train where you can, and follow your host’s guidance on water and waste.'] },
    ],
  },
  'host-protection': {
    title: 'Host protection cover',
    intro: 'We’re putting a protection programme in place for hosts before bookings with real payments begin.',
    draft: true,
    sections: [
      { heading: 'What’s planned', body: ['Cover for accidental damage caused by guests during a confirmed stay, with a clear claims process through the host portal.'] },
      { heading: 'Until then', body: ['Agree house rules with guests before arrival and report any problem to us through the contact form under “Trust & safety”.'] },
    ],
  },
  'hosting-resources': {
    title: 'Hosting resources',
    intro: 'Practical tips to get your listing approved quickly and booked often.',
    sections: [
      { heading: 'Photos', body: ['Use bright, horizontal photos. Start with the view or the space guests will love most, then bedrooms, bathrooms and the kitchen.'] },
      { heading: 'Description', body: ['Say what makes your place special in the first sentence. Mention how to get there, what’s nearby and what’s included.'] },
      { heading: 'Pricing', body: ['Check similar stays in your area. The nightly price covers two guests; each extra guest adds 15%. BookYourGetaway’s commission is deducted from your payout: 15% for properties you manage yourself.'] },
    ],
  },
  'community-guidelines': {
    title: 'Community guidelines',
    intro: 'BookYourGetaway works because guests and hosts treat each other, and each place, with respect.',
    sections: [
      { heading: 'Be honest', body: ['Listings must show the real place. Reviews must describe a real stay.'] },
      { heading: 'Be safe and fair', body: ['No discrimination, harassment or unsafe conditions. Hosts must provide what the listing promises.'] },
      { heading: 'Respect the place', body: ['Follow house rules, local laws and the host’s guidance on the environment.'] },
    ],
  },
  help: {
    title: 'Help Center',
    intro: 'Answers to the most common questions. Can’t find yours? Contact us.',
    sections: [
      { heading: 'How do I book a stay?', body: ['Search for a destination, open a stay, choose your dates and guests, then select Reserve (or Request to book for stays whose hosts approve each booking). You’ll sign in with Google or your phone number to confirm.'] },
      { heading: 'How is the price worked out?', body: ['The nightly price covers two guests. Each extra guest adds 15% to the nightly total. There are no extra booking or service fees.'] },
      { heading: 'How do I cancel?', body: ['Go to Trips in your account and choose Cancel booking. You can cancel until the day before check-in. See the cancellation policy for details.'] },
      { heading: 'When am I charged?', body: ['Stays managed by BookYourGetaway are booked instantly and charged when you pay. For stays run by their owners, you send a request: the amount is held on your card or UPI and only charged if the host accepts within 24 hours. Otherwise the hold is released.'] },
      { heading: 'How do I list my property?', body: ['Choose “List your property” at the top of any page. Your listing is reviewed by our team before it goes live.'] },
    ],
  },
  'cancellation-policy': {
    title: 'Cancellation policy',
    intro: 'Plans change. Here’s how cancellations work on BookYourGetaway.',
    draft: true,
    sections: [
      { heading: 'Guests', body: ['You can cancel a confirmed booking from Trips in your account until the day before check-in.', 'Cancellations made at least 48 hours before check-in (by noon on the check-in date) are refunded in full. Later cancellations are refunded except for the first night. Requests that the host hasn’t accepted yet can be cancelled at no cost.'] },
      { heading: 'Hosts', body: ['Hosts should honour every confirmed booking. If a host must cancel, contact us straight away so we can help the guest rebook.'] },
    ],
  },
  'trust-safety': {
    title: 'Trust & Safety',
    intro: 'How we keep BookYourGetaway safe for guests and hosts.',
    sections: [
      { heading: 'Reviewed listings', body: ['Every new listing, and every edit to a live listing, is checked by our team before guests can book it.'] },
      { heading: 'Verified reviews', body: ['Only guests who completed a stay can leave a review.'] },
      { heading: 'Your account', body: ['You sign in with Google or a one-time code sent to your phone, so there’s no password to steal. Never share a sign-in code with anyone, including people claiming to be from BookYourGetaway.'] },
      { heading: 'Report a problem', body: ['Use the contact form and choose “Trust & safety”. For emergencies, contact local services first.'] },
    ],
  },
  privacy: {
    title: 'Privacy policy',
    intro: 'What we collect, why, and your choices.',
    draft: true,
    sections: [
      { heading: 'What we collect', body: ['Account details (name, email, phone), bookings, saved stays, reviews and messages you send us. Hosts also provide listing details.'] },
      { heading: 'How we use it', body: ['To run bookings, show your trips and listings, contact you about your stays, keep the platform safe and improve it.'] },
      { heading: 'Sharing', body: ['Your host sees your name, dates and phone number for bookings at their property. We don’t sell personal data.'] },
      { heading: 'Your choices', body: ['You can update your profile at any time. To delete your account, contact us.'] },
    ],
  },
  terms: {
    title: 'Terms of service',
    intro: 'The rules for using BookYourGetaway.',
    draft: true,
    sections: [
      { heading: 'Accounts', body: ['You must give accurate information and keep access to your Google account or phone number secure. You’re responsible for activity on your account.'] },
      { heading: 'Bookings', body: ['A booking is an agreement between the guest and the host. BookYourGetaway provides the platform and support.'] },
      { heading: 'Listings', body: ['Hosts must have the right to rent their property and must describe it accurately. We may remove listings that break these terms.'] },
      { heading: 'Testing period', body: ['During testing, no payments are processed and bookings may be cleared.'] },
    ],
  },
}

export const defaultPages: ContentPage[] = Object.entries(pages).map(([slug, p]) => ({ slug, draft: false, ...p }))

/**
 * Settings a visitor's browser has no business seeing: what the platform emails and texts, how host
 * earnings are held and paid, what promotion plans cost, and how the server behaves. All of it was
 * being sent to every visitor along with the rest of the settings — several kilobytes of
 * notification wording on every page load — and now stays inside the API.
 *
 * Commission rates stay public on purpose: a host is shown what BookYourGetaway's share will be before
 * they list a property.
 */
export const PRIVATE_SETTING_KEYS = ['notifications', 'payouts', 'promotions', 'server', 'subscriptions', 'gst'] as const

/** What GET /api/site returns: the public settings plus whether online payment (Razorpay) is on. */
export type PublicSite = Omit<SiteSettings, (typeof PRIVATE_SETTING_KEYS)[number]> & { paymentsOnline: boolean }

/** Drops the private sections. Used by the API on the way out, so nothing has to remember to. */
export function publicSettings(settings: SiteSettings): Omit<SiteSettings, (typeof PRIVATE_SETTING_KEYS)[number]> {
  const out = { ...settings } as Record<string, unknown>
  for (const key of PRIVATE_SETTING_KEYS) delete out[key]
  return out as Omit<SiteSettings, (typeof PRIVATE_SETTING_KEYS)[number]>
}

export const defaultPublicSite: PublicSite = { ...publicSettings(defaultSiteSettings), paymentsOnline: false }
