import { useEffect, useState } from 'react'
import { EmptyState, ErrorNote, PageHeader, Panel, Spinner, StatusBadge } from '@meridian/ui'
import { bookingWhen, DEPOSIT_PHOTO_LIMIT, depositClaimOpen, depositWindowLeft, formatPrice, REQUEST_HOURS } from '@meridian/shared'
import { api, hostApi, type HostBooking } from '@meridian/shared/client'

export function HostBookings() {
  const [bookings, setBookings] = useState<HostBooking[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => {
    setError(null)
    hostApi.bookings().then((r) => setBookings(r.bookings)).catch((e) => setError(e.message))
  }
  useEffect(load, [])

  if (error) return <ErrorNote message={error} onRetry={load} />
  if (!bookings) return <Spinner />

  const requests = bookings.filter((b) => b.status === 'Requested').sort((a, b) => (a.expiresAt ?? '').localeCompare(b.expiresAt ?? ''))
  const rest = bookings.filter((b) => b.status !== 'Requested')
  // Deposits whose window is still open, soonest to close first: this is the only moment an owner
  // can say anything, so it goes above the table rather than being hidden in a row.
  const claimable = bookings
    .filter((b) => depositClaimOpen(b.deposit))
    .sort((a, b) => (a.deposit.claimBy ?? '').localeCompare(b.deposit.claimBy ?? ''))

  return (
    <>
      <PageHeader title="Bookings" description="Requests to answer and reservations for your properties. Payouts are after BookYourGetaway’s commission." />
      <div className="space-y-8">
        {requests.length > 0 && (
          <Panel title={`Requests to answer (${requests.length})`}>
            <p className="text-xs text-slate-500 mb-4">Accept or decline within {REQUEST_HOURS} hours. Unanswered requests expire, and the guest isn’t charged.</p>
            <ul className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {requests.map((b) => <RequestCard key={b.code} booking={b} onDone={load} />)}
            </ul>
          </Panel>
        )}
        {claimable.length > 0 && (
          <Panel title={`Damage deposits you can still claim against (${claimable.length})`}>
            <p className="text-xs text-slate-500 mb-4">
              BookYourGetaway is holding these, not the guest. Say nothing and each one goes back to its guest when the
              window closes — which is what happens on almost every stay. Claim only for real damage, with photographs:
              the guest sees exactly what you wrote and can ask us to look into it.
            </p>
            <ul className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {claimable.map((b) => <ClaimCard key={b.code} booking={b} onDone={load} />)}
            </ul>
          </Panel>
        )}
        <Panel title="All bookings">
          {rest.length === 0 ? <EmptyState icon="calendar-days" title="No bookings yet" body="Bookings appear here as soon as a guest reserves one of your live listings." /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 uppercase font-bold text-slate-400 border-b border-slate-200">
                  <tr>
                    <th className="p-3">Guest</th><th className="p-3">Stay</th><th className="p-3">Dates</th><th className="p-3">Guests</th>
                    <th className="p-3">Phone</th><th className="p-3">Guest paid</th><th className="p-3">Commission</th><th className="p-3">Your payout</th><th className="p-3">Deposit</th><th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rest.map((b) => (
                    <tr key={b.code}>
                      <td className="p-3 font-semibold text-slate-900">{b.guestName}{b.specialRequests && <p className="font-normal text-slate-500 max-w-[220px] mt-1">“{b.specialRequests}”</p>}</td>
                      <td className="p-3">{b.property.title}</td>
                      <td className="p-3 whitespace-nowrap">{b.kind === 'dayuse' && <span className="block text-[10px] font-extrabold uppercase text-brand-yellow-600">Day out</span>}{bookingWhen(b)}</td>
                      <td className="p-3 tabular-nums">{b.guests}</td>
                      <td className="p-3 whitespace-nowrap">{b.contactPhone}</td>
                      <td className="p-3 tabular-nums">{b.status === 'Declined' || b.status === 'Expired' ? <span className="text-slate-400">Not charged</span> : formatPrice(b.total - b.refunded)}</td>
                      <td className="p-3 tabular-nums whitespace-nowrap">{formatPrice(b.commission)} <span className="text-slate-400">({b.commissionPct}%)</span></td>
                      <td className="p-3 font-bold text-slate-900 tabular-nums">{formatPrice(b.payout)}</td>
                      <td className="p-3 whitespace-nowrap"><DepositCell booking={b} /></td>
                      <td className="p-3"><StatusBadge status={b.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  )
}

/** "5 h 20 min left" until the request expires. */
function timeLeft(iso: string | null) {
  if (!iso) return ''
  const mins = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60_000))
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min left` : `${mins} min left`
}

function RequestCard({ booking: b, onDone }: { booking: HostBooking; onDone: () => void }) {
  const [mode, setMode] = useState<'idle' | 'declining'>('idle')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const urgent = !!b.expiresAt && Date.parse(b.expiresAt) - Date.now() < 3 * 3_600_000

  const act = async (kind: 'accept' | 'decline') => {
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'accept') await hostApi.acceptBooking(b.code)
      else await hostApi.declineBooking(b.code, reason.trim())
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  return (
    <li className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-3 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-sm text-slate-900">{b.guestName} <span className="font-normal text-slate-500">· {b.guests} {b.guests === 1 ? 'guest' : 'guests'}</span></p>
          <p className="text-xs text-slate-600">{b.property.title}</p>
          <p className="text-xs font-semibold text-slate-800 mt-1">{b.kind === 'dayuse' ? 'Day out · ' : ''}{bookingWhen(b)}</p>
        </div>
        <span className={`text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full whitespace-nowrap ${urgent ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
          <i className="fa-solid fa-hourglass-half mr-1" aria-hidden="true"></i>{timeLeft(b.expiresAt)}
        </span>
      </div>
      {b.specialRequests && <p className="text-xs text-slate-600 bg-white rounded-xl p-3">“{b.specialRequests}”</p>}
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div><dt className="text-slate-400 font-bold uppercase text-[10px]">Guest pays</dt><dd className="font-semibold tabular-nums">{formatPrice(b.total)}</dd></div>
        <div><dt className="text-slate-400 font-bold uppercase text-[10px]">Commission ({b.commissionPct}%)</dt><dd className="font-semibold tabular-nums">{formatPrice(b.commission)}</dd></div>
        <div><dt className="text-slate-400 font-bold uppercase text-[10px]">Your payout</dt><dd className="font-extrabold text-slate-900 tabular-nums">{formatPrice(b.payout)}</dd></div>
      </dl>
      {mode === 'declining' ? (
        <div className="space-y-2">
          <label htmlFor={`reason-${b.code}`} className="block text-xs font-bold text-slate-600">Message to the guest (optional)</label>
          <textarea id={`reason-${b.code}`} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Sorry, we’re closed for repairs that week."
            className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs focus:outline-none focus:border-brand-500" />
          <div className="flex gap-2 text-xs font-bold">
            <button type="button" disabled={!!busy} onClick={() => act('decline')} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-400 text-white">{busy === 'decline' ? 'Declining…' : 'Decline request'}</button>
            <button type="button" onClick={() => setMode('idle')} className="px-3 py-2 text-slate-600">Back</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2 text-xs font-bold">
          <button type="button" disabled={!!busy} onClick={() => act('accept')} className="flex-1 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-slate-400 text-white">
            {busy === 'accept' ? 'Accepting…' : 'Accept'}
          </button>
          <button type="button" disabled={!!busy} onClick={() => setMode('declining')} className="flex-1 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700">Decline</button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-rose-600 font-semibold">{error}</p>}
    </li>
  )
}

/** Where one booking's deposit stands, in a table cell's worth of words. */
function DepositCell({ booking: b }: { booking: HostBooking }) {
  const d = b.deposit
  if (d.state === 'none' || d.held <= 0) return <span className="text-slate-300">—</span>
  if (d.state === 'returned') return <span className="text-slate-400">Returned to guest</span>
  if (d.state === 'settled') {
    return d.awarded > 0
      ? <span className="font-semibold text-brand-700">{formatPrice(d.awarded)} to you</span>
      : <span className="text-slate-400">Returned to guest</span>
  }
  if (d.state === 'claimed') {
    return (
      <span className="font-semibold text-amber-700">
        {formatPrice(d.claim?.amount ?? 0)} claimed
        <span className="block font-normal text-slate-400">
          {d.claim?.guestDecision === 'disputed' ? 'Guest disputed — with our team' : 'Waiting on the guest'}
        </span>
      </span>
    )
  }
  const left = depositWindowLeft(d.claimBy)
  return (
    <span className="text-slate-600">
      {formatPrice(d.held)} held
      <span className="block text-slate-400">{left ? (left === 'closed' ? 'Window closed' : left) : 'Until check-out'}</span>
    </span>
  )
}

/** Claiming against a deposit: how much, what happened, and photographs of it. */
function ClaimCard({ booking: b, onDone }: { booking: HostBooking; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ amount: '', reason: '' })
  const [photos, setPhotos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setError(null)
    try {
      const added = await Promise.all([...files].slice(0, DEPOSIT_PHOTO_LIMIT - photos.length).map((f) => api.upload(f, 'claim')))
      setPhotos((p) => [...p, ...added.map((a) => a.url)].slice(0, DEPOSIT_PHOTO_LIMIT))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await hostApi.claimDeposit(b.code, { amount: Number(form.amount), reason: form.reason, photos })
      onDone()
    } catch (err) {
      const fields = (err as { fields?: Record<string, string> }).fields ?? {}
      setError(Object.keys(fields).length ? Object.values(fields).join(' ') : (err as Error).message)
      setBusy(false)
    }
  }

  return (
    <li className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-sm text-slate-900 truncate">{b.property.title}</p>
          <p className="text-xs text-slate-500 mt-0.5">{b.guestName} · {bookingWhen(b)}</p>
        </div>
        <p className="text-right shrink-0">
          <span className="block font-extrabold text-slate-900 text-sm tabular-nums">{formatPrice(b.deposit.held)}</span>
          <span className="block text-[11px] font-bold uppercase text-amber-600">{depositWindowLeft(b.deposit.claimBy)}</span>
        </p>
      </div>

      {!open ? (
        <button type="button" onClick={() => setOpen(true)}
          className="mt-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold py-2 px-4 rounded-xl">
          <i className="fa-solid fa-triangle-exclamation mr-1.5 text-amber-500" aria-hidden="true"></i>Report damage
        </button>
      ) : (
        <form className="mt-4 space-y-3" onSubmit={submit}>
          <div>
            <label htmlFor={`amount-${b.code}`} className="block text-xs font-bold uppercase text-slate-500">How much are you claiming?</label>
            <div className="flex items-center mt-1">
              <span className="px-3 py-2.5 bg-slate-100 border border-r-0 border-slate-200 rounded-l-xl text-sm text-slate-600">₹</span>
              <input id={`amount-${b.code}`} type="number" min={1} max={b.deposit.held} step="any" required value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-32 bg-white border border-slate-200 rounded-r-xl p-2.5 text-sm font-semibold focus:outline-none focus:border-brand-500" />
            </div>
            <p className="text-xs text-slate-400 mt-1">At most {formatPrice(b.deposit.held)}. Ask for what it costs to put right, not for the whole deposit.</p>
          </div>
          <div>
            <label htmlFor={`reason-${b.code}`} className="block text-xs font-bold uppercase text-slate-500">What happened?</label>
            <textarea id={`reason-${b.code}`} rows={3} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Say what was damaged, where it is, and what it costs to repair or replace."
              className="w-full mt-1 bg-white border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500" />
            <p className="text-xs text-slate-400 mt-1">The guest reads this exactly as you write it.</p>
          </div>
          <div>
            <label htmlFor={`photos-${b.code}`} className="block text-xs font-bold uppercase text-slate-500 mb-1">Photographs</label>
            {photos.length > 0 && (
              <div className="flex gap-2 flex-wrap mb-2">
                {photos.map((src) => (
                  <span key={src} className="relative">
                    <img src={src} alt="Damage you are claiming for" className="w-16 h-16 rounded-xl object-cover border border-slate-200" />
                    <button type="button" aria-label="Remove this photo" onClick={() => setPhotos((p) => p.filter((x) => x !== src))}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold">×</button>
                  </span>
                ))}
              </div>
            )}
            {photos.length < DEPOSIT_PHOTO_LIMIT && (
              <input id={`photos-${b.code}`} type="file" accept="image/*" multiple onChange={(e) => addPhotos(e.target.files)} className="text-xs text-slate-500" />
            )}
            <p className="text-xs text-slate-400 mt-1">A claim with no photographs rarely goes the owner’s way.</p>
          </div>
          {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="bg-slate-900 disabled:bg-slate-400 text-white text-xs font-bold py-2.5 px-5 rounded-xl">
              {busy ? 'Sending…' : 'Send this claim'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 px-5 rounded-xl">Never mind</button>
          </div>
        </form>
      )}
    </li>
  )
}
