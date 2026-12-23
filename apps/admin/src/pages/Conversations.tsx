import { useEffect, useMemo, useState } from 'react'
import { EmptyState, ErrorNote, PageHeader, Panel, Spinner } from '@meridian/ui'
import { MESSAGE_LIMIT, formatDate, type Thread, type ThreadSummary } from '@meridian/shared'
import { adminApi, api } from '@meridian/shared/client'

/*
 * Every conversation between a guest and an owner, and a way to step into one.
 *
 * The service has always allowed this — a thread read by your team is not marked read for the two
 * people in it, and both the guest's and the owner's screens already draw a message from us in its
 * own dark bubble, labelled. The listing and the reply box were the only parts missing.
 *
 * Stepping in is not neutral. Both sides see that BookYourGetaway is in the room, which is right
 * when a booking has gone wrong and wrong when it is only being watched. So the box says so.
 */

export function Conversations() {
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null)
  const [open, setOpen] = useState<Thread | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    adminApi.conversations().then((r) => setThreads(r.threads)).catch((e) => setError(e.message))
  }
  useEffect(load, [])

  const openThread = (id: string) => {
    api.conversation(id).then((r) => setOpen(r.thread)).catch((e) => setError(e.message))
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!threads) return []
    if (!q) return threads
    return threads.filter((t) =>
      [t.guestName, t.hostName, t.property.title, t.lastMessage].some((f) => f.toLowerCase().includes(q)))
  }, [threads, query])

  if (error && !threads) return <ErrorNote message={error} onRetry={load} />
  if (!threads) return <Spinner />

  return (
    <>
      <PageHeader
        title="Conversations"
        description="What guests and owners have said to each other about a stay. Reading one here does not mark it read for either of them. Writing in one is visible to both, as BookYourGetaway."
      />

      {error && <div className="mb-6"><ErrorNote message={error} /></div>}

      {threads.length === 0 ? (
        <Panel>
          <EmptyState
            icon="comments" title="No conversations yet"
            body="When a guest asks an owner about a stay, the exchange appears here. Enquiries sent through the contact form are under Messages instead."
          />
        </Panel>
      ) : (
        <>
          <div className="mb-5">
            <label className="block">
              <span className="sr-only">Search conversations</span>
              <input
                value={query} onChange={(e) => setQuery(e.target.value)} type="search"
                placeholder="Search by guest, owner, stay or words said"
                className="w-full sm:max-w-md bg-white border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[24rem_minmax(0,1fr)] gap-6 items-start">
            <Panel>
              {shown.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing matches “{query}”.</p>
              ) : (
                <ul className="divide-y divide-slate-100 -my-2 max-h-[34rem] overflow-y-auto">
                  {shown.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button" onClick={() => openThread(t.id)} aria-current={open?.id === t.id ? 'true' : undefined}
                        className={`w-full text-left py-3 px-2 rounded-xl transition ${open?.id === t.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}
                      >
                        <span className="flex items-start gap-3">
                          {t.property.image && <img src={t.property.image} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />}
                          <span className="min-w-0 flex-1">
                            <span className="block font-bold text-sm text-slate-900 truncate">{t.guestName} <span className="font-normal text-slate-400">and</span> {t.hostName}</span>
                            <span className="block text-xs text-slate-500 truncate">{t.property.title}</span>
                            <span className="block text-xs text-slate-400 truncate">{t.lastMessage || 'No messages yet'}</span>
                            <span className="block text-[11px] text-slate-400">
                              {formatDate(t.lastAt.slice(0, 10), { day: 'numeric', month: 'short' })}
                              {t.booked ? ' · has booked' : ' · no booking'}
                            </span>
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            {open
              ? <Conversation thread={open} onSent={(t) => { setOpen(t); load() }} />
              : <Panel><p className="text-sm text-slate-500">Choose a conversation to read it.</p></Panel>}
          </div>
        </>
      )}
    </>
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

  const who = (from: Thread['messages'][number]['from']) =>
    from === 'guest' ? thread.guestName : from === 'host' ? thread.hostName : 'BookYourGetaway'

  return (
    <Panel title={`${thread.guestName} and ${thread.hostName}`} subtitle={`about ${thread.property.title}`}>
      {!thread.booked && (
        <p className="text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-4">
          <i className="fa-solid fa-circle-info mr-1.5 text-amber-600" aria-hidden="true"></i>
          No booking between these two, so phone numbers and email addresses are hidden from each of them. You can see
          what was written; they cannot. A confirmed booking unmasks it for both.
        </p>
      )}

      <ul className="space-y-3 max-h-[26rem] overflow-y-auto pr-1">
        {thread.messages.map((m) => (
          <li key={m.id} className={`flex ${m.from === 'admin' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
              m.from === 'admin' ? 'bg-slate-900 text-white' : m.from === 'host' ? 'bg-brand-50 text-slate-900' : 'bg-slate-100 text-slate-900'
            }`}>
              <p className={`text-[11px] font-bold mb-0.5 ${m.from === 'admin' ? 'text-white/70' : 'text-slate-500'}`}>
                {m.authorName || who(m.from)}
                {m.from === 'admin' && ' · us'}
                {m.from === 'host' && ' · owner'}
              </p>
              <p className="text-sm whitespace-pre-line break-words">{m.body}</p>
              <p className={`text-[10px] mt-1 ${m.from === 'admin' ? 'text-white/60' : 'text-slate-400'}`}>
                {new Date(m.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                {m.masked && ' · contact details hidden'}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={send} className="mt-4">
        <label className="block">
          <span className="sr-only">Write to both of them</span>
          <textarea
            value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={MESSAGE_LIMIT}
            placeholder="Write to both of them, as BookYourGetaway…"
            className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-sm focus:outline-none focus:border-brand-500 resize-none"
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
          <p className="text-[11px] text-slate-400 flex-1 min-w-[14rem]">
            Both the guest and the owner will see this, marked as from us. There is no way to write to only one of them here.
          </p>
          <button
            type="submit" disabled={sending || !body.trim()}
            className="shrink-0 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold py-2.5 px-5 rounded-2xl text-sm"
          >
            {sending ? 'Sending…' : 'Send as BookYourGetaway'}
          </button>
        </div>
      </form>
      {error && <p role="alert" className="text-xs text-rose-600 font-semibold mt-2">{error}</p>}
    </Panel>
  )
}
