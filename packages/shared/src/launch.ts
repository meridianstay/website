/**
 * The holding page the marketplace sits behind until it opens.
 *
 * A domain goes live long before the business does. Until the opening date this puts a countdown
 * in front of the website so a visitor who finds the address early is told when to come back,
 * rather than being let loose in a marketplace that is not ready to take their money.
 *
 * It lifts itself. Once the moment passes, the website opens without anybody having to be awake to
 * switch it off — the date is the switch, and the toggle only says whether the date applies.
 *
 * Be clear about what this is: a shutter over the shopfront, not a lock on the door. The pages are
 * still in the download and the API still answers, so it keeps an early visitor from wandering in;
 * it does not hide anything from somebody determined to look.
 */

export interface LaunchSettings {
  /** Hold the website behind the countdown until the opening moment. */
  enabled: boolean
  /** Opening day, as YYYY-MM-DD, read in IST. */
  date: string
  /** Opening time on that day, as HH:MM in IST. */
  time: string
  /** Show the clock, or just say the words. */
  showCountdown: boolean
  /** Offer to write when it opens. Goes to the control centre's Messages, like any other enquiry. */
  collectEmails: boolean
  eyebrow: string
  title: string
  /** The tail of the title, in brand colours. */
  highlight: string
  message: string
  /** The photograph behind it all. Blank falls back to the built-in one. */
  image: string
}

export const defaultLaunchSettings: LaunchSettings = {
  enabled: true,
  date: '2027-01-15',
  time: '00:00',
  showCountdown: true,
  collectEmails: true,
  eyebrow: 'Opening soon',
  title: 'The quiet places of India,',
  highlight: 'all in one place',
  message: 'Farmstays on working land, cottages in the pines, houseboats on the backwaters and villas with nobody else in sight. We are putting the last of them in order. Come back on the fifteenth.',
  image: '',
}

/**
 * Whether a day on the calendar is real.
 *
 * `Date.parse` is no help on its own: it reads 31 February quite happily and hands back 3 March,
 * so an admin who mistyped would be told nothing and the website would open three days late. This
 * asks the date back for its own day and checks it is the one that went in.
 */
export function realDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const [y, m, d] = date.split('-').map(Number)
  const at = new Date(Date.UTC(y, m - 1, d))
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d
}

/** The opening instant, in IST. Invalid settings read as "already open" rather than locking anyone out. */
export function launchAt(launch: Pick<LaunchSettings, 'date' | 'time'>): number {
  const at = Date.parse(`${launch.date}T${(launch.time || '00:00')}:00+05:30`)
  return Number.isNaN(at) ? 0 : at
}

/** Whether the website should be held back right now. */
export function beforeLaunch(launch: LaunchSettings, now: Date = new Date()): boolean {
  return launch.enabled && now.getTime() < launchAt(launch)
}

export interface TimeLeft { days: number; hours: number; minutes: number; seconds: number; done: boolean }

/** What the clock reads. Never counts below zero. */
export function timeLeft(at: number, now: Date = new Date()): TimeLeft {
  const ms = at - now.getTime()
  if (ms <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, done: true }
  const s = Math.floor(ms / 1000)
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60, done: false }
}

/** "Thursday, 15 January 2027 at 12:00 am", for the line under the clock. */
export function launchWhen(launch: Pick<LaunchSettings, 'date' | 'time'>): string {
  const at = launchAt(launch)
  if (!at) return ''
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
  }).format(at)
}

/**
 * What the seed left on a site, counted. A client preview wants all of it; the real website, on the
 * day it opens, wants none — a visitor who can see fifteen invented farmstays can also try to book
 * one. The control centre shows this so the question is answered by looking rather than guessing.
 */
export interface DemoInventory {
  accounts: number
  listings: number
  bookings: number
  reviews: number
  coupons: number
  promotions: number
}

export const hasDemoData = (found: DemoInventory | null | undefined): boolean =>
  !!found && Object.values(found).some((n) => n > 0)

/** "15 listings, 28 bookings and 16 accounts" — only the parts that are actually there. */
export function demoSummary(found: DemoInventory): string {
  const parts: string[] = []
  const say = (n: number, one: string, many = `${one}s`) => n > 0 && parts.push(`${n} ${n === 1 ? one : many}`)
  say(found.listings, 'listing')
  say(found.bookings, 'booking')
  say(found.reviews, 'review')
  say(found.accounts, 'demo account')
  say(found.coupons, 'coupon')
  say(found.promotions, 'host advert')
  if (!parts.length) return 'nothing'
  if (parts.length === 1) return parts[0]
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * The link an admin can hand to anyone — an investor, a listing owner, a friend — to walk the
 * website while it is still held behind the countdown. It is a key, not a secret: anyone who has it
 * is through, and it stays through until `?preview=0` sends them back.
 */
export function previewLink(origin: string, path = '/'): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}${path}${path.includes('?') ? '&' : '?'}preview=1`
}
