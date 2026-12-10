import {
  DEPOSIT_PHOTO_LIMIT, DEPOSIT_REASON_LIMIT, defaultDepositSettings, depositClaimOpen, depositDeadline, depositRemainder,
  type DepositSettings, type Me,
} from '@meridian/shared'
import { auditLogRepo, bookingsRepo, contentRepo, type BookingDoc, type StoredClaim } from '../repositories'
import { AppError } from '../http/errors'
import { checkLength, collect, str } from '../http/validate'
import { nowISO } from '../store/db'

/**
 * The damage deposit, from the moment it is taken to the moment it is gone.
 *
 * The money is held by BookYourGetaway and never reaches the owner's payout on its own. It goes
 * back to the guest unless the owner claims within the window and the claim is upheld. Every path
 * out of 'held' ends with the guest being paid something and being told why.
 *
 * Refunding is handed in as `refund` rather than imported, because the booking service owns the
 * Razorpay call and importing it here would make a circle.
 */

export const depositSettings = async (): Promise<DepositSettings> =>
  (await contentRepo.settings()).deposits ?? defaultDepositSettings

/** Gives money back on a booking. Supplied by the booking service, which owns the gateway. */
export type RefundFn = (b: BookingDoc, amountMinor: number) => Promise<void>

let refundMoney: RefundFn = async () => {
  throw new Error('The deposit service was used before a refund path was given to it.')
}
export const setDepositRefunder = (fn: RefundFn) => { refundMoney = fn }

/** Tells somebody what happened to their deposit. Supplied by the booking service; failures never throw. */
export type AnnounceFn = (event: 'deposit.returned' | 'deposit.claimed' | 'deposit.settled', b: BookingDoc, extra: Record<string, string>) => Promise<void>
let announce: AnnounceFn = async () => {}
export const setDepositAnnouncer = (fn: AnnounceFn) => { announce = fn }

const rupees = (minor: number) => `₹${Math.round(minor / 100).toLocaleString('en-IN')}`

/** The amount to hold for a booking, or zero when deposits are off or the stay asks for none. */
export async function depositToHold(securityDepositMinor: number, paysOnline: boolean): Promise<number> {
  const settings = await depositSettings()
  if (!settings.enabled || !paysOnline) return 0
  return Math.max(0, Math.min(securityDepositMinor, Math.round(settings.maxAmount * 100)))
}

export const depositService = {
  /**
   * Starts the clock once a stay is over. Called by the nightly job for every booking that checked
   * out, so an owner's window begins whether or not anyone opened the app.
   */
  async openWindow(b: BookingDoc): Promise<boolean> {
    if (b.depositState !== 'held' || b.depositClaimBy) return false
    const { claimHours } = await depositSettings()
    await bookingsRepo.setFields(b.code, { depositClaimBy: depositDeadline(b.checkOut, b.checkOutTime, claimHours) })
    return true
  },

  /**
   * Gives the whole deposit back because nobody claimed in time. The money is the guest's by
   * default: this needs no decision from anyone, which is the entire point of holding it here
   * rather than in the owner's pocket.
   */
  async returnInFull(b: BookingDoc, why = 'the claim window closed with no claim'): Promise<boolean> {
    if (b.depositState !== 'held') return false
    const held = b.depositHeldMinor ?? 0
    if (held > 0) await refundMoney(b, held)
    await bookingsRepo.setFields(b.code, {
      depositState: 'returned', depositAwardedMinor: 0, depositReturnedMinor: held,
      depositDecision: `Returned in full: ${why}.`, depositDecidedAt: nowISO(), depositClaimBy: null,
    })
    await auditLogRepo.record(null, 'deposit.returned', 'booking', b.code, { amountMinor: held, why })
    await announce('deposit.returned', b, { deposit: rupees(held) })
    return true
  },

  /** Every deposit whose window has run out, given back. Run nightly. */
  async returnDue(): Promise<number> {
    const due = await bookingsRepo.depositsDue(nowISO())
    let returned = 0
    for (const b of due) if (await this.returnInFull(b)) returned++
    return returned
  },

  /**
   * The owner says the guest damaged something. Nothing is paid out here: a claim only stops the
   * automatic return and puts the question to the guest.
   */
  async claim(host: Me, code: string, input: { amount: number; reason: string; photos?: unknown }) {
    const b = await bookingsRepo.find(code)
    if (!b || b.hostId !== host.id) throw new AppError(404, 'That booking no longer exists.')
    const held = b.depositHeldMinor ?? 0
    // Say which of these it is. "No deposit" would read as a mistake to an owner who watched one
    // being taken and has just missed the window.
    if (b.depositState === 'returned') {
      throw new AppError(400, 'The window for claiming against this deposit has closed, and the money has gone back to the guest.')
    }
    if (b.depositState === 'claimed') throw new AppError(400, 'You have already claimed against this deposit.')
    if (b.depositState === 'settled') throw new AppError(400, 'This deposit has already been settled.')
    if (b.depositState !== 'held' || held <= 0) {
      throw new AppError(400, 'There is no deposit being held for this booking.')
    }
    if (!depositClaimOpen({ state: 'held', claimBy: b.depositClaimBy ?? null })) {
      throw new AppError(400, b.depositClaimBy
        ? 'The window for claiming against this deposit has closed. The money has gone back to the guest.'
        : 'You can claim against a deposit once the guest has checked out.')
    }
    const amount = Number(input.amount)
    const reason = str(input.reason)
    const photos = Array.isArray(input.photos) ? input.photos.map(str).filter(Boolean).slice(0, DEPOSIT_PHOTO_LIMIT) : []
    collect({
      amount: !Number.isFinite(amount) || amount <= 0
        ? 'Say how much you are claiming.'
        : Math.round(amount * 100) > held
          ? `You can claim at most ${rupees(held)}, which is what is being held.`
          : null,
      reason: checkLength(reason, 'What happened', 20, DEPOSIT_REASON_LIMIT),
    })
    const claim: StoredClaim = {
      amountMinor: Math.round(amount * 100), reason, photos, filedAt: nowISO(),
      guestReply: null, guestRepliedAt: null, guestDecision: null,
    }
    await bookingsRepo.setFields(code, { depositState: 'claimed', depositClaim: claim })
    await auditLogRepo.record(host, 'deposit.claim', 'booking', code, { amountMinor: claim.amountMinor })
    await announce('deposit.claimed', b, {
      deposit: rupees(held), claimAmount: rupees(claim.amountMinor), claimReason: reason,
    })
    return bookingsRepo.find(code)
  },

  /**
   * The guest answers. Accepting settles it there and then — they have agreed, so there is nothing
   * for anyone to decide. Disputing leaves it for our team, and says so.
   */
  async respond(guest: Me, code: string, input: { accept: boolean; reply?: string }) {
    const b = await bookingsRepo.find(code)
    if (!b || b.guestId !== guest.id) throw new AppError(404, 'That booking no longer exists.')
    if (b.depositState !== 'claimed' || !b.depositClaim) throw new AppError(400, 'There is no claim against this deposit.')
    if (b.depositClaim.guestDecision) throw new AppError(400, 'You have already answered this claim.')
    const reply = str(input.reply)
    if (reply) collect({ reply: checkLength(reply, 'Your answer', 2, DEPOSIT_REASON_LIMIT) })
    const decision = input.accept ? 'accepted' as const : 'disputed' as const
    const claim: StoredClaim = { ...b.depositClaim, guestReply: reply || null, guestRepliedAt: nowISO(), guestDecision: decision }
    await bookingsRepo.setFields(code, { depositClaim: claim })
    await auditLogRepo.record(guest, `deposit.${decision}`, 'booking', code, { amountMinor: claim.amountMinor })
    if (!input.accept) return bookingsRepo.find(code)
    // Agreed by the person whose money it is, so it needs no third opinion.
    await this.settle(null, code, claim.amountMinor / 100, 'The guest accepted the owner’s claim.')
    return bookingsRepo.find(code)
  },

  /**
   * Decides a claim: how much of the held deposit the owner gets, with the rest going back to the
   * guest. `by` is null when the guest accepted and there was nothing to decide.
   */
  async settle(by: Me | null, code: string, awarded: number, note: string) {
    const b = await bookingsRepo.find(code)
    if (!b) throw new AppError(404, 'That booking no longer exists.')
    const held = b.depositHeldMinor ?? 0
    if (b.depositState !== 'claimed') throw new AppError(400, 'There is no claim waiting to be decided on this booking.')
    const amount = Number(awarded)
    const reason = str(note)
    collect({
      awarded: !Number.isFinite(amount) || amount < 0
        ? 'Say how much of the deposit the owner gets. Zero is allowed.'
        : Math.round(amount * 100) > held
          ? `The owner cannot be awarded more than the ${rupees(held)} being held.`
          : null,
      note: by ? checkLength(reason, 'Your reasoning', 10, DEPOSIT_REASON_LIMIT) : null,
    })
    const awardedMinor = Math.round(amount * 100)
    const backMinor = depositRemainder(held, awardedMinor)
    if (backMinor > 0) await refundMoney(b, backMinor)
    await bookingsRepo.setFields(code, {
      depositState: 'settled', depositAwardedMinor: awardedMinor, depositReturnedMinor: backMinor,
      depositDecision: reason, depositDecidedAt: nowISO(), depositClaimBy: null,
    })
    await auditLogRepo.record(by, 'deposit.settled', 'booking', code, { awardedMinor, returnedMinor: backMinor })
    await announce('deposit.settled', b, {
      deposit: rupees(held), claimAmount: rupees(awardedMinor), refund: rupees(backMinor),
    })
    return bookingsRepo.find(code)
  },

  /** Every claim waiting on our team: the guest disputed it, or never answered. */
  async disputed() {
    return bookingsRepo.depositsClaimed()
  },
}
