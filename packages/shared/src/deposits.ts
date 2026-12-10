/**
 * Damage deposits, held by BookYourGetaway rather than handed over in cash.
 *
 * What used to happen: the guest gave the owner five thousand rupees at the door and hoped to get
 * it back. No record, no receipt, and nobody to ask if it did not come back.
 *
 * What happens now: the deposit is taken with the booking payment and held by the platform. It is
 * never paid out to the owner with their earnings. After check-out the owner has a short window to
 * claim against it, with photographs and a reason; if they do not, the whole amount goes back to
 * the guest automatically, without anybody having to ask. A claim the guest accepts is settled at
 * once; one they dispute goes to BookYourGetaway to decide.
 *
 * The honest part, which the guest is told in plain words at checkout and again on the booking:
 * this is real money leaving their account, not a hold on a card. Indian cards cannot be
 * pre-authorised for the length of a stay, so pretending otherwise would be a lie. What the guest
 * gets instead of a promise is a deadline.
 */

/** Where a booking's deposit stands. */
export type DepositState =
  /** This stay asks for no deposit. */
  | 'none'
  /** Taken with the booking and held by the platform. */
  | 'held'
  /** The owner has claimed against it; the amount is not yet decided. */
  | 'claimed'
  /** Given back to the guest in full. */
  | 'returned'
  /** Part or all of it went to the owner; the rest went back to the guest. */
  | 'settled'

/** How long after check-out an owner has to claim, before the money goes back by itself. */
export const DEPOSIT_CLAIM_HOURS = 48

/** The most a stay may ask for, so nobody lists a cottage with a ₹2,00,000 deposit. */
export const DEPOSIT_LIMIT = 50_000

export const DEPOSIT_REASON_LIMIT = 1200

/** The most photographs an owner may attach to one claim. */
export const DEPOSIT_PHOTO_LIMIT = 8

export interface DepositClaim {
  /** What the owner is asking for, in rupees. Never more than what is held. */
  amount: number
  reason: string
  /** Photographs of the damage. An empty list is allowed but reads badly to whoever decides. */
  photos: string[]
  filedAt: string
  /** What the guest said back, if anything. */
  guestReply: string | null
  guestRepliedAt: string | null
  /** 'accepted' by the guest, 'disputed' by the guest, or null while they have not answered. */
  guestDecision: 'accepted' | 'disputed' | null
}

export interface DepositView {
  state: DepositState
  /** What was taken and is being held, in rupees. */
  held: number
  /** What went to the owner once it was settled. */
  awarded: number
  /** What went back to the guest. */
  returned: number
  /** When the money goes back by itself if nobody claims. Null once it is no longer waiting. */
  claimBy: string | null
  claim: DepositClaim | null
  /** Why it was settled the way it was, written by whoever decided. */
  decision: string | null
  decidedAt: string | null
}

export const emptyDeposit: DepositView = {
  state: 'none', held: 0, awarded: 0, returned: 0, claimBy: null, claim: null, decision: null, decidedAt: null,
}

export interface DepositSettings {
  /**
   * Off means deposits go back to being cash at the door: the listing still shows the amount, but
   * nothing is taken online. A deposit already held is still seen through to its end.
   */
  enabled: boolean
  /** Hours after check-out that an owner has to claim. */
  claimHours: number
  /** The most any one listing may ask for. */
  maxAmount: number
}

export const defaultDepositSettings: DepositSettings = {
  enabled: true,
  claimHours: DEPOSIT_CLAIM_HOURS,
  maxAmount: DEPOSIT_LIMIT,
}

/**
 * When the claim window shuts. Counted from check-out time on the check-out day, in IST, because
 * that is when the owner can actually walk in and look at the room.
 */
export function depositDeadline(checkOut: string, checkOutTime: string, claimHours = DEPOSIT_CLAIM_HOURS): string {
  const left = Date.parse(`${checkOut}T${checkOutTime || '11:00'}:00+05:30`)
  const from = Number.isNaN(left) ? Date.parse(`${checkOut}T11:00:00+05:30`) : left
  return new Date(from + Math.max(1, claimHours) * 3_600_000).toISOString()
}

/** Whether an owner may still claim against this deposit. */
export const depositClaimOpen = (d: Pick<DepositView, 'state' | 'claimBy'>, now = new Date()): boolean =>
  d.state === 'held' && !!d.claimBy && Date.parse(d.claimBy) > now.getTime()

/** Whether the window has shut with nobody claiming, so the money should go back. */
export const depositDue = (d: Pick<DepositView, 'state' | 'claimBy'>, now = new Date()): boolean =>
  d.state === 'held' && !!d.claimBy && Date.parse(d.claimBy) <= now.getTime()

/** "2 days left" / "6 hours left" / "closed" — what the owner and the guest both read. */
export function depositWindowLeft(claimBy: string | null, now = new Date()): string {
  if (!claimBy) return ''
  const ms = Date.parse(claimBy) - now.getTime()
  if (!Number.isFinite(ms) || ms <= 0) return 'closed'
  const hours = Math.ceil(ms / 3_600_000)
  if (hours >= 48) return `${Math.round(hours / 24)} days left`
  if (hours > 1) return `${hours} hours left`
  return 'less than an hour left'
}

/**
 * What a guest is actually asked for at checkout: the stay, and the deposit on top. Kept apart on
 * purpose — the deposit is not revenue, carries no commission and no GST, and is not part of what
 * the owner is owed. Every figure that becomes an invoice line or a payout uses `total`; only the
 * card is charged `charged`.
 */
export function chargeWithDeposit(total: number, deposit: number): { total: number; deposit: number; charged: number } {
  const held = Math.max(0, Math.round(deposit))
  return { total, deposit: held, charged: total + held }
}

/** What is left for the guest once the owner has been awarded their part. */
export const depositRemainder = (held: number, awarded: number) => Math.max(0, held - Math.max(0, Math.min(held, awarded)))
