import { useState } from 'react'
import { useAuth } from '@meridian/ui'
import { MESSAGE_LIMIT } from '@meridian/shared'
import { api, appLink } from '@meridian/shared/client'

// The one thing between browsing and booking for a stay the owner runs themselves: being able to
// ask. The answer arrives in the guest's account, and the owner is told it is waiting.

export function AskTheOwner({ propertyId, hostName }: { propertyId: number; hostName: string }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    setSending(true)
    setError(null)
    try {
      await api.askOwner(propertyId, body.trim())
      setSent(true)
      setBody('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <section className="bg-brand-50 border border-brand-100 rounded-2xl p-5">
        <p className="font-bold text-slate-900 text-sm">
          <i className="fa-solid fa-circle-check text-brand-600 mr-2" aria-hidden="true"></i>
          Sent to {hostName}
        </p>
        <p className="text-sm text-slate-600 mt-1.5">
          Their reply turns up in your messages, and we will email you when it does.
        </p>
        <a href={appLink('account', '/messages')} className="inline-block mt-3 text-xs font-bold text-brand-700 hover:underline">
          Go to your messages →
        </a>
      </section>
    )
  }

  if (!open) {
    return (
      <section className="rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-700">
          <span className="font-bold text-slate-900">Something you need to know first?</span>{' '}
          Ask {hostName} before you book.
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="shrink-0 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold py-2.5 px-5 rounded-xl transition"
        >
          <i className="fa-solid fa-comments mr-1.5" aria-hidden="true"></i>Ask a question
        </button>
      </section>
    )
  }

  if (!user) {
    return (
      <section className="rounded-2xl border border-slate-200 p-5">
        <p className="text-sm text-slate-700">Sign in and we will send your question to {hostName}, with their reply to your account.</p>
        <a href={`${appLink('website', '/login')}?next=${encodeURIComponent(window.location.pathname)}`}
          className="inline-block mt-3 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold py-2.5 px-5 rounded-xl">
          Sign in to ask
        </a>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-slate-200 p-5">
      <form onSubmit={send}>
        <label htmlFor="ask-owner" className="block font-bold text-slate-900 text-sm mb-2">Ask {hostName} a question</label>
        <textarea
          id="ask-owner" autoFocus rows={3} value={body} maxLength={MESSAGE_LIMIT}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Is the pool heated in December? Can you arrange an airport pickup?"
          className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500 resize-none"
        />
        <p className="text-xs text-slate-500 mt-1.5">
          Phone numbers and email addresses are hidden until a booking is confirmed — then you will both have each
          other’s details anyway.
        </p>
        {error && <p role="alert" className="text-xs text-rose-600 font-semibold mt-2">{error}</p>}
        <div className="flex items-center gap-3 mt-3">
          <button type="submit" disabled={sending || !body.trim()}
            className="bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white text-xs font-bold py-2.5 px-5 rounded-xl">
            {sending ? 'Sending…' : 'Send question'}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="text-xs font-semibold text-slate-500">Not now</button>
        </div>
      </form>
    </section>
  )
}
