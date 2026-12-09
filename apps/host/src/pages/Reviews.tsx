import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorNote, PageHeader, Panel, Spinner } from '@meridian/ui'
import { REVIEW_REPLY_LIMIT, formatDate, type HostReview } from '@meridian/shared'
import { hostApi } from '@meridian/shared/client'

// What guests said after staying, and what this client says back. A reply appears under the review
// on the marketplace and on the client's own website, so it is worth writing properly: it is read
// by everyone deciding whether to book, not by the guest who wrote the review.

const stars = (n: number) => '★★★★★'.slice(0, Math.round(n)).padEnd(5, '☆')

export function Reviews() {
  const [reviews, setReviews] = useState<HostReview[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'unanswered'>('all')

  const load = () => {
    setError(null)
    hostApi.reviews().then((r) => setReviews(r.reviews)).catch((e) => setError(e.message))
  }
  useEffect(load, [])

  const summary = useMemo(() => {
    if (!reviews?.length) return null
    const avg = reviews.reduce((a, r) => a + r.rating, 0) / reviews.length
    return { count: reviews.length, avg: Math.round(avg * 10) / 10, unanswered: reviews.filter((r) => !r.reply).length }
  }, [reviews])

  if (error && !reviews) return <ErrorNote message={error} onRetry={load} />
  if (!reviews) return <Spinner />

  const shown = filter === 'unanswered' ? reviews.filter((r) => !r.reply) : reviews

  return (
    <>
      <PageHeader
        eyebrow="Reviews"
        title="What guests said"
        description={summary
          ? `${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}, averaging ${summary.avg} out of 5.${summary.unanswered ? ` ${summary.unanswered} ${summary.unanswered === 1 ? 'has' : 'have'} no reply yet.` : ' Every one has a reply.'}`
          : 'Reviews of your stays, and your answers to them.'}
      />

      {reviews.length === 0 ? (
        <Panel>
          <EmptyState
            icon="star" title="No reviews yet"
            body="A guest can review a stay the day after they check out, and we invite them by email. The first few matter most — they are what the next guest reads."
            action={<Link to="/listings" className="bg-brand-600 text-white text-xs font-bold py-3 px-6 rounded-2xl">Your listings</Link>}
          />
        </Panel>
      ) : (
        <>
          {summary && summary.unanswered > 0 && (
            <div className="flex flex-wrap gap-2 mb-5">
              {([['all', `All ${summary.count}`], ['unanswered', `Needs a reply (${summary.unanswered})`]] as const).map(([value, label]) => (
                <button
                  key={value} type="button" onClick={() => setFilter(value)}
                  aria-pressed={filter === value}
                  className={`text-xs font-bold py-2 px-4 rounded-2xl border transition ${
                    filter === value ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >{label}</button>
              ))}
            </div>
          )}
          <div className="space-y-4">
            {shown.map((r) => (
              <ReviewCard key={r.id} review={r} onSaved={setReviews} />
            ))}
          </div>
        </>
      )}
    </>
  )
}

function ReviewCard({ review, onSaved }: { review: HostReview; onSaved: (reviews: HostReview[]) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(review.reply ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = (reply: string) => {
    setSaving(true)
    setError(null)
    hostApi.replyToReview(review.id, reply)
      .then((r) => { onSaved(r.reviews); setEditing(false) })
      .catch((e) => setError(e.message))
      .finally(() => setSaving(false))
  }

  const left = REVIEW_REPLY_LIMIT - draft.length

  return (
    <Panel>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-bold text-slate-900">
          {review.authorName}
          <span className="ml-3 text-brand-yellow-500 tracking-[0.15em]" aria-label={`${review.rating} out of 5`}>{stars(review.rating)}</span>
        </p>
        <p className="text-xs text-slate-500">
          {review.property.title} · {formatDate(review.createdAt.slice(0, 10), { month: 'long', year: 'numeric' })}
        </p>
      </div>

      {(review.propertyRating || review.serviceRating) && (
        <p className="text-[11px] text-slate-400 mt-1">
          {review.propertyRating ? `The stay ${review.propertyRating}/5` : ''}
          {review.propertyRating && review.serviceRating ? ' · ' : ''}
          {review.serviceRating ? `Your service ${review.serviceRating}/5` : ''}
        </p>
      )}

      <p className="text-sm text-slate-700 mt-3 leading-relaxed whitespace-pre-line">{review.comment}</p>

      {review.reply && !editing ? (
        <div className="mt-4 border-l-4 border-brand-200 bg-slate-50 rounded-r-xl pl-4 pr-4 py-3">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Your reply</p>
          <p className="text-sm text-slate-700 mt-1 leading-relaxed whitespace-pre-line">{review.reply}</p>
          <div className="flex gap-4 mt-3">
            <button type="button" onClick={() => { setDraft(review.reply ?? ''); setEditing(true) }} className="text-xs font-bold text-brand-700 hover:underline">
              Edit
            </button>
            <button type="button" onClick={() => save('')} disabled={saving} className="text-xs font-bold text-slate-500 hover:underline disabled:opacity-50">
              Take it down
            </button>
          </div>
        </div>
      ) : editing ? (
        <form
          onSubmit={(e) => { e.preventDefault(); save(draft.trim()) }}
          className="mt-4"
        >
          <label htmlFor={`reply-${review.id}`} className="text-xs font-bold text-slate-500 uppercase tracking-wide">Your reply</label>
          <textarea
            id={`reply-${review.id}`} value={draft} onChange={(e) => setDraft(e.target.value)}
            rows={4} maxLength={REVIEW_REPLY_LIMIT} autoFocus
            placeholder="Thank them, answer anything they raised, and say what you have changed. Everyone deciding whether to book reads this."
            className="w-full mt-2 rounded-2xl border border-slate-200 p-4 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
            <p className={`text-[11px] ${left < 100 ? 'text-brand-700' : 'text-slate-400'}`}>{left} characters left</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing(false)} className="text-xs font-bold text-slate-500 py-2.5 px-4 rounded-2xl hover:bg-slate-100">
                Cancel
              </button>
              <button type="submit" disabled={saving || draft.trim().length < 2} className="bg-brand-600 text-white text-xs font-bold py-2.5 px-6 rounded-2xl disabled:opacity-50">
                {saving ? 'Saving…' : 'Publish reply'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="mt-4 text-xs font-bold text-brand-700 hover:underline">
          <i className="fa-solid fa-comment mr-1.5" aria-hidden="true"></i>Reply to this
        </button>
      )}

      {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
    </Panel>
  )
}
