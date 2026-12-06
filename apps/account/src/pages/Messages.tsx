import { useEffect, useRef, useState } from 'react'
import { EmptyState, ErrorNote, PageHeader, Panel, Spinner } from '@meridian/ui'
import { MESSAGE_LIMIT, formatDate, type Thread, type ThreadSummary } from '@meridian/shared'
import { api, appLink } from '@meridian/shared/client'

// Conversations with the owners of the stays a guest has asked about or booked.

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
      // Opening it clears the count, so the list has to agree.
      setThreads((all) => all?.map((t) => (t.id === id ? { ...t, unread: 0 } : t)) ?? null)
    }).catch((e) => setError(e.message))
  }

  if (error && !threads) return <ErrorNote message={error} onRetry={load} />
  if (!threads) return <Spinner />

  return (
    <>
      <PageHeader
        title="Messages"
        description={threads.length
          ? 'Questions you have asked owners, and what they said back.'
          : 'Ask an owner anything before you book — this is where their answer arrives.'}
      />
      {threads.length === 0 ? (
        <Panel>
          <EmptyState
            icon="comments" title="No messages yet"
            body="On any stay you are looking at, there is a button to ask the owner a question. Their reply turns up here."
            action={<a href={appLink('website', '/search')} className="bg-brand-600 text-white text-xs font-bold py-3 px-6 rounded-2xl">Find a stay</a>}
          />
        </Panel>
      ) : (
        <ThreadList threads={threads} open={open} onOpen={openThread} onSent={(t) => { setOpen(t); load() }} who="guest" />
      )}
    </>
  )
}

/** The list beside the open conversation. Shared with the owner's side of the portal. */
export function ThreadList({ threads, open, onOpen, onSent, who }: {
  threads: ThreadSummary[]
  open: Thread | null
  onOpen: (id: string) => void
  onSent: (thread: Thread) => void
  who: 'guest' | 'host'
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[22rem_minmax(0,1fr)] gap-6 items-start">
      <Panel>
        <ul className="divide-y divide-slate-100 -my-2">
          {threads.map((t) => (
            <li key={t.id}>
              <button
                type="button" onClick={() => onOpen(t.id)}
                aria-current={open?.id === t.id ? 'true' : undefined}
                className={`w-full text-left py-3 px-2 rounded-xl transition ${open?.id === t.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}
              >
                <span className="flex items-start gap-3">
                  {t.property.image && <img src={t.property.image} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 truncate">{who === 'guest' ? t.property.title : t.guestName}</span>
                      {t.unread > 0 && (
                        <span className="shrink-0 min-w-[18px] h-[18px] px-1.5 rounded-full bg-brand-600 text-white text-[10px] font-bold leading-[18px] text-center tabular-nums">{t.unread}</span>
                      )}
                    </span>
                    <span className="block text-xs text-slate-500 truncate">{t.lastMessage || 'No messages yet'}</span>
                    <span className="block text-[11px] text-slate-400">{formatDate(t.lastAt.slice(0, 10), { day: 'numeric', month: 'short' })}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {open ? <Conversation thread={open} onSent={onSent} who={who} /> : (
        <Panel><p className="text-sm text-slate-500">Choose a conversation to read it.</p></Panel>
      )}
    </div>
  )
}

function Conversation({ thread, onSent, who }: { thread: Thread; onSent: (t: Thread) => void; who: 'guest' | 'host' }) {
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [thread.messages.length, thread.id])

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

  const title = who === 'guest' ? thread.property.title : thread.guestName
  const sub = who === 'guest' ? `with ${thread.hostName}` : `about ${thread.property.title}`

  return (
    <Panel title={title} subtitle={sub}>
      {!thread.booked && (
        <p className="text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-4">
          <i className="fa-solid fa-circle-info mr-1.5 text-amber-600" aria-hidden="true"></i>
          Phone numbers and email addresses are hidden until a booking is confirmed. Once it is, you will both have
          each other’s details on the booking itself.
        </p>
      )}

      <ul className="space-y-3 max-h-[26rem] overflow-y-auto pr-1">
        {thread.messages.map((m) => {
          const mine = m.from === who
          return (
            <li key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                m.from === 'admin' ? 'bg-slate-900 text-white'
                  : mine ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-900'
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
        <div ref={end} />
      </ul>

      <form onSubmit={send} className="mt-4 flex items-end gap-2">
        <label className="flex-1 min-w-0">
          <span className="sr-only">Your message</span>
          <textarea
            value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={MESSAGE_LIMIT}
            placeholder="Write a message…"
            className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500 resize-none"
          />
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
