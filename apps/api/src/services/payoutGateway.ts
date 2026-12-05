import { AppError } from '../http/errors'
import type { GatewayConfig } from './payments'

// Sending money out, through RazorpayX Payouts.
//
// Bookings are collected into the platform's own account and the client is owed their share, so
// what is wanted here is a transfer out — not Route, which splits a payment between merchants at
// the moment it is captured. RazorpayX pays a *fund account*, which belongs to a *contact*: both
// are made once per client and then kept, so the second payout to the same client is one call.
//
// Nothing here moves money without an admin asking for it. There is no automatic daily sweep.

export interface PayoutConfig extends GatewayConfig {
  /** The RazorpayX account the money leaves from, e.g. "2323230000000000". */
  accountNumber: string
}

export type PayoutState = 'queued' | 'processing' | 'processed' | 'reversed' | 'cancelled' | 'failed'

export interface GatewayPayout {
  id: string
  status: PayoutState
  /** The bank's reference once it has one — the UTR a client can trace. */
  utr: string | null
  amount: number
  failure_reason?: string | null
}

export interface PayoutDestination {
  /** Where the money goes. A bank account needs the number and IFSC; UPI needs the handle. */
  kind: 'bank' | 'upi'
  holder: string
  accountNumber?: string
  ifsc?: string
  upiId?: string
  /** So Razorpay can tell one client from another, and reach them if something bounces. */
  email: string | null
  phone: string | null
  reference: string
}

export interface PayoutGateway {
  /** Makes the contact and fund account for a client, or returns the ones already made. */
  openAccount(cfg: PayoutConfig, to: PayoutDestination): Promise<{ contactId: string; fundAccountId: string }>
  send(cfg: PayoutConfig, args: { fundAccountId: string; amountMinor: number; mode: 'IMPS' | 'NEFT' | 'UPI'; reference: string; narration: string }): Promise<GatewayPayout>
  fetch(cfg: PayoutConfig, payoutId: string): Promise<GatewayPayout>
  ping(cfg: PayoutConfig): Promise<void>
}

async function x<T>(cfg: PayoutConfig, method: string, path: string, body?: object, idempotency?: string): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64')}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      // Razorpay will not take the same key twice, which is what stops a retry paying a client
      // a second time when the first reply was lost on the way back.
      ...(idempotency ? { 'X-Payout-Idempotency': idempotency } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new AppError(502, 'Couldn’t reach RazorpayX. Nothing has been sent — please try again.')
  })
  const data = (await res.json().catch(() => ({}))) as { error?: { description?: string } }
  if (!res.ok) {
    if (res.status === 401) throw new AppError(502, 'RazorpayX rejected the API keys. Check them in Settings → Payments.')
    throw new AppError(502, `RazorpayX: ${data.error?.description ?? `request failed (${res.status})`}`)
  }
  return data as T
}

export const razorpayXGateway: PayoutGateway = {
  async openAccount(cfg, to) {
    const contact = await x<{ id: string }>(cfg, 'POST', '/contacts', {
      name: to.holder.slice(0, 50),
      email: to.email ?? undefined,
      contact: to.phone ?? undefined,
      type: 'vendor',
      reference_id: to.reference,
    })
    const fund = await x<{ id: string }>(cfg, 'POST', '/fund_accounts', to.kind === 'bank'
      ? {
        contact_id: contact.id,
        account_type: 'bank_account',
        bank_account: { name: to.holder.slice(0, 50), ifsc: to.ifsc, account_number: to.accountNumber },
      }
      : { contact_id: contact.id, account_type: 'vpa', vpa: { address: to.upiId } })
    return { contactId: contact.id, fundAccountId: fund.id }
  },

  send: (cfg, a) => x<GatewayPayout>(cfg, 'POST', '/payouts', {
    account_number: cfg.accountNumber,
    fund_account_id: a.fundAccountId,
    amount: a.amountMinor,
    currency: 'INR',
    mode: a.mode,
    purpose: 'vendor bill',
    queue_if_low_balance: true,
    reference_id: a.reference,
    narration: a.narration.slice(0, 30),
  }, a.reference),

  fetch: (cfg, id) => x<GatewayPayout>(cfg, 'GET', `/payouts/${encodeURIComponent(id)}`),

  async ping(cfg) {
    await x(cfg, 'GET', `/payouts?account_number=${encodeURIComponent(cfg.accountNumber)}&count=1`)
  },
}

let gateway: PayoutGateway = razorpayXGateway
/** For tests only. */
export const setPayoutGateway = (g: PayoutGateway) => {
  gateway = g
}
export const payoutGateway = () => gateway
