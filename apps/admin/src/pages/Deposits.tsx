import { useEffect, useState } from 'react'
import { EmptyState, ErrorNote, PageHeader, Panel, Spinner } from '@meridian/ui'
import { bookingWhen, formatDate, formatPrice } from '@meridian/shared'
import { adminApi, type HostBooking } from '@meridian/shared/client'

type Claim = HostBooking & { hostName: string }

/**
 * Damage deposit claims that need deciding.
 *
 * Two people disagree about the guest's money, which we are holding. Our job is to read both of
 * them and award a number between nothing and what is held. The page puts the owner's claim and
 * the guest's answer side by side, with the photographs, so the decision is made on what was
 * actually said rather than on who complained most recently.
 *
 * A guest who never answered also lands here: silence is not consent, so somebody still looks.
 */
export function Deposits() {
  const [claims, setClaims] = useState<Claim[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    adminApi.deposits().then((r) => setClaims(r.deposits)).catch((e) => setError(e.message))
  }
  useEffect(load, [])

  if (error && !claims) return <ErrorNote message={error} onRetry={load} />
  if (!claims) return <Spinner />

  const disputed = claims.filter((c) => c.deposit.claim?.guestDecision === 'disputed')
  const waiting = claims.filter((c) => c.deposit.claim?.guestDecision !== 'disputed')

  return (
    <>
      <PageHeader
        title="Deposit claims"
        description="Owners who have claimed against a guest's damage deposit. The money is ours to hold until one of these is decided; whatever is not awarded goes straight back to the guest."
      />
      {claims.length === 0 ? (
        <Panel title="Nothing to decide">
          <EmptyState icon="shield-halved" title="No claims waiting"
            body="Deposits go back to guests on their own when nobody claims, which is almost always. Anything an owner claims against shows up here." />
        </Panel>
      ) : (
        <div className="space-y-8">
          {disputed.length > 0 && (
            <Panel title={`Disputed by the guest (${disputed.length})`}>
              <ul className="space-y-6">{disputed.map((c) => <ClaimRow key={c.code} claim={c} onDone={load} />)}</ul>
            </Panel>
          )}
          {waiting.length > 0 && (
            <Panel title={`The guest has not answered (${waiting.length})`}>
              <p className="text-xs text-slate-500 mb-4">
                Nothing has been paid to the owner. Decide these as you would a dispute: the guest not writing back is
                not the same as the guest agreeing.
              </p>
              <ul className="space-y-6">{waiting.map((c) => <ClaimRow key={c.code} claim={c} onDone={load} />)}</ul>
            </Panel>
          )}
        </div>
      )}
    </>
  )
}

function ClaimRow({ claim: b, onDone }: { claim: Claim; onDone: () => void }) {
  const d = b.deposit
  const c = d.claim!
  const [awarded, setAwarded] = useState(String(c.amount))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const settle = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await adminApi.settleDeposit(b.code, Number(awarded), note)
      onDone()
    } catch (err) {
      const fields = (err as { fields?: Record<string, string> }).fields ?? {}
      setError(Object.keys(fields).length ? Object.values(fields).join(' ') : (err as Error).message)
      setBusy(false)
    }
  }

  const back = Math.max(0, d.held - Math.min(d.held, Number(awarded) || 0))

  return (
    <li className="border border-slate-200 rounded-2xl overflow-hidden">
      <div className="bg-slate-50 px-4 py-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200">
        <div>
          <p className="font-bold text-sm text-slate-900">{b.property.title}</p>
          <p className="text-xs text-slate-500 mt-0.5">
            {b.guestName} stayed {bookingWhen(b)} · owner {b.hostName} · booking <span className="font-mono">{b.code}</span>
          </p>
        </div>
        <p className="text-right">
          <span className="block text-xs font-bold uppercase text-slate-400">Held</span>
          <span className="block font-extrabold text-slate-900 tabular-nums">{formatPrice(d.held)}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs font-bold uppercase text-slate-500">
            The owner claims {formatPrice(c.amount)}
            <span className="block font-normal normal-case text-slate-400 mt-0.5">
              Filed {formatDate(c.filedAt.slice(0, 10), { day: 'numeric', month: 'long' })}
            </span>
          </p>
          <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">{c.reason}</p>
          {c.photos.length > 0 ? (
            <div className="flex gap-2 flex-wrap mt-3">
              {c.photos.map((src) => (
                <a key={src} href={src} target="_blank" rel="noreferrer">
                  <img src={src} alt="Photograph the owner attached" className="w-20 h-20 rounded-xl object-cover border border-slate-200" />
                </a>
              ))}
            </div>
          ) : (
            <p className="text-xs font-semibold text-amber-700 mt-3">
              <i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>No photographs attached.
            </p>
          )}
        </div>

        <div className="p-4">
          <p className="text-xs font-bold uppercase text-slate-500">
            {c.guestDecision === 'disputed' ? 'The guest disputes it' : 'The guest has not answered'}
            {c.guestRepliedAt && (
              <span className="block font-normal normal-case text-slate-400 mt-0.5">
                Answered {formatDate(c.guestRepliedAt.slice(0, 10), { day: 'numeric', month: 'long' })}
              </span>
            )}
          </p>
          {c.guestReply
            ? <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">{c.guestReply}</p>
            : <p className="text-sm text-slate-400 mt-2">They said nothing. Decide on the owner’s evidence alone.</p>}
          <p className="text-xs text-slate-500 mt-3">Reach them on {b.contactPhone}.</p>
        </div>
      </div>

      <form className="bg-slate-50 border-t border-slate-200 p-4 space-y-3" onSubmit={settle}>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor={`award-${b.code}`} className="block text-xs font-bold uppercase text-slate-500">Award the owner</label>
            <div className="flex items-center mt-1">
              <span className="px-3 py-2.5 bg-slate-100 border border-r-0 border-slate-200 rounded-l-xl text-sm text-slate-600">₹</span>
              <input id={`award-${b.code}`} type="number" min={0} max={d.held} step="any" value={awarded} onChange={(e) => setAwarded(e.target.value)}
                className="w-32 bg-white border border-slate-200 rounded-r-xl p-2.5 text-sm font-semibold focus:outline-none focus:border-brand-500" />
            </div>
          </div>
          <div className="flex gap-2 pb-1">
            <button type="button" onClick={() => setAwarded('0')} className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold py-2 px-3 rounded-xl">Nothing</button>
            <button type="button" onClick={() => setAwarded(String(c.amount))} className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold py-2 px-3 rounded-xl">All they asked</button>
          </div>
          <p className="text-xs text-slate-600 pb-2">
            <span className="font-bold text-slate-900">{formatPrice(back)}</span> goes back to {b.guestName.split(' ')[0]}.
          </p>
        </div>
        <div>
          <label htmlFor={`note-${b.code}`} className="block text-xs font-bold uppercase text-slate-500">Why</label>
          <textarea id={`note-${b.code}`} rows={2} required value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Both of them read this, so write it as you would to their face."
            className="w-full mt-1 bg-white border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500" />
        </div>
        {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
        <button type="submit" disabled={busy} className="bg-slate-900 disabled:bg-slate-400 text-white text-xs font-bold py-2.5 px-5 rounded-xl">
          {busy ? 'Settling…' : 'Settle this claim'}
        </button>
      </form>
    </li>
  )
}
