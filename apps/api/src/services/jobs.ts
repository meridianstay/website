import { addDays, todayISO, type CronRun, type Me } from '@meridian/shared'
import { analyticsRepo, auditLogRepo, bookingsRepo, serverStateRepo } from '../repositories'
import { bookingService } from './bookings'
import { campaignService } from './campaigns'
import { pushService } from './push'
import { subscriptionService } from './subscriptions'
import { calendarSyncService } from './calendarSync'
import { analyticsService } from './analytics'
import { payoutService } from './payouts'
import { currencyService } from './currency'
import { depositService } from './deposits'
import { AppError } from '../http/errors'

// The work that happens on a clock rather than because someone did something. The hosting calls
// these once a day (see the `crons` block in vercel.json); an admin can also press Run now on the
// Server page, which is how they get run at all until the scheduler is set up.
//
// Each run is recorded, so the Server page can say plainly whether anything is calling us.

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Deposits, once a day. Opening a window and closing it are the same job on purpose: a stay that
 * ended today gets its window, and one whose window ran out gets its money back, in that order.
 */
async function settleDeposits() {
  let opened = 0
  for (const b of await bookingsRepo.depositsToOpen(todayISO())) if (await depositService.openWindow(b)) opened++
  return { opened, returned: await depositService.returnDue() }
}

const JOBS: Record<string, () => Promise<{ result: Record<string, unknown>; summary: string }>> = {
  async daily() {
    const [messages, schedule, pushed, subs, swept, payouts, rates, deposits] = await Promise.all([
      bookingService.sendDailyMessages(),
      campaignService.refreshSchedule(),
      pushService.sendDueCampaigns(),
      subscriptionService.expireLapsed(),
      sweepAnalytics(),
      // RazorpayX queues a transfer and settles it later, so what `send` replied is rarely the end
      // of the story. This is what moves a payout from Processing to Paid.
      payoutService.reconcile(),
      // Guide prices in other currencies. A failed fetch keeps yesterday's rates rather than
      // blanking them, so this never stops the rest of the run.
      currencyService.refresh().catch((err) => ({ updated: false, skipped: false, source: 'fallback' as const, detail: (err as Error).message })),
      // Damage deposits: start the owner's window for stays that have ended, and give back every
      // deposit whose window ran out. A guest's money coming back must not wait on anybody opening
      // the app, so this is the only thing that returns it.
      settleDeposits(),
    ])
    // Only what actually happened is worth reporting: a run that did nothing should say so plainly
    // rather than listing five zeroes.
    const parts = [
      messages.reminders && plural(messages.reminders, 'check-in reminder'),
      messages.invites && plural(messages.invites, 'review invitation'),
      schedule.started && `${schedule.started} ${schedule.started === 1 ? 'offer' : 'offers'} started`,
      schedule.finished && `${schedule.finished} ${schedule.finished === 1 ? 'offer' : 'offers'} finished`,
      pushed.sent && plural(pushed.sent, 'push notification'),
      pushed.failed && `${pushed.failed} failed to send`,
      subs.expired && `${subs.expired} ${subs.expired === 1 ? 'subscription' : 'subscriptions'} ran out`,
      swept.forgotten && `${swept.forgotten} ${swept.forgotten === 1 ? 'day' : 'days'} of visit counts forgotten`,
      payouts.paid && `${payouts.paid} ${payouts.paid === 1 ? 'payout' : 'payouts'} reached their bank`,
      payouts.failed && `${payouts.failed} ${payouts.failed === 1 ? 'payout' : 'payouts'} came back`,
      // A refresh that worked is the normal case, and so is a deployment that never calls the
      // rate service at all; only a real failure is worth a line.
      !rates.updated && !rates.skipped && `exchange rates not refreshed: ${rates.detail}`,
      deposits.returned && `${plural(deposits.returned, 'deposit')} returned`,
      deposits.opened && `${plural(deposits.opened, 'claim window')} opened`,
    ].filter(Boolean)
    return {
      result: { ...messages, campaigns: { ...schedule, ...pushed }, subscriptions: subs, analytics: swept, payouts, rates, deposits },
      summary: parts.length ? parts.join(', ') : 'nothing was due',
    }
  },

  async expire() {
    const expired = await bookingService.expireStale()
    return { result: { expired }, summary: expired ? `${plural(expired, 'booking')} released` : 'nothing was due' }
  },

  /** Reads every other platform's calendar, so nobody sells the same night twice. */
  async calendars() {
    const r = await calendarSyncService.syncAll()
    const parts = [
      `${plural(r.feeds, 'calendar')} read`,
      r.failed ? `${r.failed} failing` : '',
      r.clashes ? `${plural(r.clashes, 'clash')} needing attention` : '',
    ].filter(Boolean)
    return { result: r, summary: r.feeds ? parts.join(', ') : 'no calendars are being synced' }
  },
}

/**
 * Runs one job and remembers that it ran. A job that throws is recorded as failed and the error is
 * passed on, so the scheduler sees a non-200 and the page shows what went wrong.
 */
export async function runJob(name: string, by: CronRun['by'], admin?: Me) {
  const job = JOBS[name]
  if (!job) throw new AppError(404, 'No such job.')
  try {
    const { result, summary } = await job()
    const run = await serverStateRepo.recordJobRun(name, { ok: true, summary, by })
    if (admin) await auditLogRepo.record(admin, 'server.job.run', 'server', name, { summary })
    return { run, result }
  } catch (err) {
    const message = (err as Error).message.slice(0, 200)
    await serverStateRepo.recordJobRun(name, { ok: false, summary: message, by })
    throw err
  }
}

/**
 * Keeps the visit counts from growing for ever: yesterday's documents are trimmed if an odd burst
 * of paths made one large, and anything past the retention the control centre set is dropped.
 */
async function sweepAnalytics() {
  const settings = await analyticsService.settings()
  await analyticsRepo.compact(addDays(todayISO(), -1))
  const forgotten = await analyticsRepo.forget(addDays(todayISO(), -Math.max(30, settings.retentionDays)))
  return { forgotten }
}
