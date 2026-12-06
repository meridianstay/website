import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorNote, PageHeader, Panel, Spinner } from '@meridian/ui'
import { MESSAGE_LIMIT, formatDate, type Thread, type ThreadSummary } from '@meridian/shared'
import { api } from '@meridian/shared/client'

// Questions guests have asked about this client's stays, and the client's answers. The same
// endpoints the guest's side uses: who is which half of a conversation is decided by the session.

export function Messages() {
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null)
  const [open, setOpen] = useState<Thread | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    api.conversations().then((r) => setThreads(r.threads)).catch((e) => setError(e.message))
  }
  useEffect(load, [])

  const openThread = (id: string) => {
    api.conversation(id).then((r) => {
      setOpen(r.thread)
      setThreads((all) => all?.map((t) => (t.id === id ? { ...t, unread: 0 } : t)) ?? null)
    }).catch((e) => setError(e.message))
  }

  if (error && !threads) return <ErrorNote message={error} onRetry={load} />
  if (!threads) return <Spinner />

  const waiting = threads.filter((t) => t.unread > 0).length

  return (
    <>
      <PageHeader
        eyebrow="Messages"
        title="Guests asking about your stays"
        description={waiting
          ? `${waiting} ${waiting === 1 ? 'conversation needs' : 'conversations need'} an answer. A guest who hears back books far more often than one who does not.`
          : 'Questions guests have asked, and what you told them.'}
      />
      {threads.length === 0 ? (
        <Panel>
          <EmptyState
            icon="comments" title="No messages yet"
            body="When a guest has a question about one of your stays, it arrives here. Answering quickly is the single cheapest thing you can do to win a booking."
            action={<Link to="/listings" className="bg-brand-600 text-white text-xs font-bold py-3 px-6 rounded-2xl">Your listings</Link>}
          />
        </Panel>
      ) : (
        <List threads={threads} open={open} onOpen={openThread} onSent={(t) => { setOpen(t); load() }} />
      )}
    </>
  )
}

function List({ threads, open, onOpen, onSent }: {
  threads: ThreadSummary[]; open: Thread | null; onOpen: (id: string) => void; onSent: (t: Thread) => void
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[22rem_minmax(0,1fr)] gap-6 items-start">
      <Panel>
        <ul className="divide-y divide-slate-100 -my-2">
          {threads.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onOpen(t.id)} aria-current={open?.id === t.id ? 'true' : undefined}
                className={`w-full text-left py-3 px-2 rounded-xl transition ${open?.id === t.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}>
                <span className="flex items-start gap-3">
                  {t.property.image && <img src={t.property.image} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 truncate">{t.guestName}</span>
                      {t.unread > 0 && (
                        <span className="shrink-0 min-w-[18px] h-[18px] px-1.5 rounded-full bg-brand-600 text-white text-[10px] font-bold leading-[18px] text-center tabular-nums">{t.unread}</span>
                      )}
                    </span>
                    <span className="block text-xs text-slate-500 truncate">{t.property.title}</span>
                    <span className="block text-xs text-slate-400 truncate">{t.lastMessage || 'No messages yet'}</span>
                    <span className="block text-[11px] text-slate-400">
                      {formatDate(t.lastAt.slice(0, 10), { day: 'numeric', month: 'short' })}
                      {t.booked && ' · has booked'}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {open ? <Conversation thread={open} onSent={onSent} /> : (
        <Panel><p className="text-sm text-slate-500">Choose a conversation to read it.</p></Panel>
      )}
    </div>
  )
}

function Conversation({ thread, onSent }: { thread: Thread; onSent: (t: Thread) => void }) {
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    setSending(true)
    setError(null)
    try {
      const { thread: next } = await api.reply(thread.id, body.trim())
      setBody('')
      onSent(next)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <Panel title={thread.guestName} subtitle={`about ${thread.property.title}`}>
      {!thread.booked && (
        <p className="text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-4">
          <i className="fa-solid fa-circle-info mr-1.5 text-amber-600" aria-hidden="true"></i>
          This guest has not booked yet, so phone numbers and email addresses are hidden on both sides. They are shown
          to each other the moment a booking is confirmed.
        </p>
      )}

      <ul className="space-y-3 max-h-[26rem] overflow-y-auto pr-1">
        {thread.messages.map((m) => {
          const mine = m.from === 'host'
          return (
            <li key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                m.from === 'admin' ? 'bg-slate-900 text-white' : mine ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-900'
              }`}>
                {!mine && <p className="text-[11px] font-bold opacity-70 mb-0.5">{m.authorName}{m.from === 'admin' ? ' · BookYourGetaway' : ''}</p>}
                <p className="text-sm whitespace-pre-line break-words">{m.body}</p>
                <p className={`text-[10px] mt-1 ${mine || m.from === 'admin' ? 'text-white/60' : 'text-slate-400'}`}>
                  {new Date(m.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                  {m.masked && ' · contact details hidden'}
                </p>
              </div>
            </li>
          )
        })}
      </ul>

      <form onSubmit={send} className="mt-4 flex items-end gap-2">
        <label className="flex-1 min-w-0">
          <span className="sr-only">Your reply</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={MESSAGE_LIMIT}
            placeholder="Write a reply…"
            className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500 resize-none" />
        </label>
        <button type="submit" disabled={sending || !body.trim()}
          className="shrink-0 bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white font-bold py-3 px-5 rounded-2xl text-sm">
          {sending ? 'Sending…' : 'Send'}
        </button>
      </form>
      {error && <p role="alert" className="text-xs text-rose-600 font-semibold mt-2">{error}</p>}
    </Panel>
  )
}
