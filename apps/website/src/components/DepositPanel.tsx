import { useState } from 'react'
import { formatDate, formatPrice, depositWindowLeft, type BookingDetail } from '@meridian/shared'
import { api } from '@meridian/shared/client'
import { useBrand } from '@meridian/ui'

/**
 * Where a guest's damage deposit stands, on their own booking.
 *
 * The panel exists because a deposit held by somebody else is only trustworthy if you can see it.
 * Every state says the same three things in different words: how much, where it is, and when it
 * comes back. The one state that asks something of the guest — a claim they have not answered —
 * leads with what the owner said and gives them both answers as buttons, not as a form to find.
 */
export function DepositPanel({ booking, onChanged }: { booking: BookingDetail; onChanged: (b: BookingDetail) => void }) {
  const brand = useBrand()
  const { deposit: d } = booking
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState<'accept' | 'dispute' | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (d.state === 'none' || d.held <= 0) return null

  const answer = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'dispute')
    setError(null)
    try {
      onChanged((await api.answerDepositClaim(booking.code, accept, reply)).booking)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const held = <span className="font-bold">{formatPrice(d.held)}</span>
  const house = `${brand.name}${brand.accent}`

  if (d.state === 'returned') {
    return (
      <Shell tone="brand" icon="circle-check" title="Your deposit is on its way back">
        <p>
          All {held} of it. {d.decision} It usually takes five to seven working days to reach the card or account you
          paid from{d.decidedAt ? `, counting from ${formatDate(d.decidedAt.slice(0, 10), { day: 'numeric', month: 'long' })}` : ''}.
        </p>
      </Shell>
    )
  }

  if (d.state === 'settled') {
    return (
      <Shell tone="slate" icon="handshake" title="Your deposit has been settled">
        <p>
          Of the {held} held, <span className="font-bold">{formatPrice(d.awarded)}</span> went to the owner and{' '}
          <span className="font-bold">{formatPrice(d.returned)}</span> is on its way back to you. Allow five to seven working days.
        </p>
        {d.decision && <p className="mt-2 text-slate-600">{d.decision}</p>}
      </Shell>
    )
  }

  if (d.state === 'claimed' && d.claim) {
    const answered = !!d.claim.guestDecision
    return (
      <Shell tone="amber" icon="triangle-exclamation" title={`The owner has claimed ${formatPrice(d.claim.amount)} of your deposit`}>
        <p className="whitespace-pre-line bg-white/70 rounded-xl p-3 text-slate-700">{d.claim.reason}</p>
        {d.claim.photos.length > 0 && (
          <div className="flex gap-2 flex-wrap mt-3">
            {d.claim.photos.map((src) => (
              <a key={src} href={src} target="_blank" rel="noreferrer">
                <img src={src} alt="Photograph of the damage claimed" className="w-20 h-20 rounded-xl object-cover border border-amber-200" />
              </a>
            ))}
          </div>
        )}
        <p className="mt-3">
          Nothing has been paid to them. The rest of the {held} comes back to you whatever happens next.
        </p>

        {answered ? (
          <p className="mt-3 font-semibold text-slate-700">
            {d.claim.guestDecision === 'disputed'
              ? `You have asked ${house} to look into this. We will write to you once it is decided.`
              : 'You accepted this claim.'}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            <label htmlFor="deposit-reply" className="block text-xs font-bold uppercase text-slate-500">
              Anything you want to add <span className="font-normal normal-case text-slate-400">(optional, but it helps if you disagree)</span>
            </label>
            <textarea
              id="deposit-reply" rows={3} value={reply} onChange={(e) => setReply(e.target.value)}
              placeholder="For example: that was already cracked when we arrived — here is a photo from check-in."
              className="w-full bg-white border border-amber-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-amber-400"
            />
            {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" onClick={() => answer(false)} disabled={!!busy}
                className="flex-1 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white font-bold py-3 rounded-2xl text-sm">
                {busy === 'dispute' ? 'Sending…' : `Ask ${house} to look into it`}
              </button>
              <button type="button" onClick={() => answer(true)} disabled={!!busy}
                className="flex-1 bg-white hover:bg-amber-100 border border-amber-300 text-slate-800 font-bold py-3 rounded-2xl text-sm">
                {busy === 'accept' ? 'Settling…' : `Accept and pay ${formatPrice(d.claim.amount)}`}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Accepting settles it straight away. Disputing puts it to our team, who look at both sides and decide.
            </p>
          </div>
        )}
      </Shell>
    )
  }

  // Still held: either the stay is ahead of them, or the window is running.
  const left = depositWindowLeft(d.claimBy)
  return (
    <Shell tone="slate" icon="shield-halved" title={`${formatPrice(d.held)} damage deposit, held by ${house}`}>
      <p>
        We are holding it, not the owner. {d.claimBy
          ? `The owner has until ${formatDate(d.claimBy.slice(0, 10), { day: 'numeric', month: 'long' })} to claim against it — ${left}. After that it comes back to you automatically, without you having to ask.`
          : `It comes back to you in full after check-out, unless the owner claims against it and tells you what for.`}
      </p>
    </Shell>
  )
}

const TONES = {
  brand: 'bg-brand-50 border-brand-100 text-brand-700',
  amber: 'bg-amber-50 border-amber-200 text-amber-700',
  slate: 'bg-slate-50 border-slate-200 text-slate-600',
}

function Shell({ tone, icon, title, children }: { tone: keyof typeof TONES; icon: string; title: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-2xl border p-4 ${TONES[tone]}`}>
      <h3 className="font-bold text-sm flex items-start gap-2">
        <i className={`fa-solid fa-${icon} mt-0.5`} aria-hidden="true"></i>
        <span>{title}</span>
      </h3>
      <div className="text-sm text-slate-700 mt-2">{children}</div>
    </section>
  )
}
