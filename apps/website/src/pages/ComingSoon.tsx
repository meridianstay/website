import { useEffect, useRef, useState, type FormEvent } from 'react'
import { galleryImages, launchAt, launchWhen, timeLeft, type LaunchSettings, type TimeLeft } from '@meridian/shared'
import { api, appLink } from '@meridian/shared/client'
import { Logo } from '@meridian/ui'

/*
 * The holding page, shown instead of the whole website until the opening moment.
 *
 * It has one job a plain "coming soon" does not: to be worth the visit. Somebody who found the
 * address early should leave knowing when to return, and an owner who found it should be able to
 * start putting their property up today rather than being told to wait.
 */
/**
 * `demoHold` means the opening moment has already passed and the server is holding the shutter
 * down anyway, because the demo listings have not been cleared yet. The clock must not be drawn in
 * that state: it would read all zeroes, and its own "let them in when it reaches zero" reload would
 * fire on every tick and trap the visitor in a reload loop.
 */
export function ComingSoon({ launch, demoHold = false }: { launch: LaunchSettings; demoHold?: boolean }) {
  const at = launchAt(launch)
  const counting = launch.showCountdown && at > 0 && !demoHold
  return (
    <div className="relative min-h-screen isolate flex flex-col text-white">
      <img src={launch.image || galleryImages.mountainDeck} alt="" className="absolute inset-0 -z-10 w-full h-full object-cover animate-ken-burns" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/85 via-slate-950/70 to-slate-950/95" />

      <header className="px-5 sm:px-8 py-6">
        <div className="max-w-[1100px] mx-auto [&_a]:text-white [&_span]:!text-white [&_.text-slate-400]:!text-white/60">
          <Logo href={null} />
        </div>
      </header>

      <main className="flex-1 flex items-center px-5 sm:px-8 py-10">
        <div className="max-w-[1100px] mx-auto w-full text-center">
          <span className="animate-fade-up inline-flex items-center gap-2 bg-brand-yellow-500/15 border border-brand-yellow-400/40 text-brand-yellow-400 px-4 py-1.5 rounded-full text-[11px] font-extrabold uppercase tracking-widest">
            <i className="fa-solid fa-seedling" aria-hidden="true"></i> {launch.eyebrow}
          </span>

          <h1 className="animate-fade-up [animation-delay:80ms] mt-7 text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.08] text-balance max-w-4xl mx-auto">
            {launch.title}{' '}
            {launch.highlight && <span className="bg-gradient-to-r from-brand-400 to-brand-yellow-400 bg-clip-text text-transparent">{launch.highlight}</span>}
          </h1>

          {launch.message && (
            <p className="animate-fade-up [animation-delay:160ms] mt-6 max-w-2xl mx-auto text-base sm:text-lg text-slate-300 font-light leading-relaxed">{launch.message}</p>
          )}

          {counting && <Countdown at={at} when={launchWhen(launch)} />}
          {demoHold && (
            <p className="animate-fade-up [animation-delay:240ms] mt-11 text-sm font-bold uppercase tracking-widest text-brand-200">
              Opening shortly
            </p>
          )}
          {launch.collectEmails && <Notify />}

          <p className="animate-fade-up [animation-delay:400ms] mt-12 text-sm text-slate-400">
            Have a place of your own to let?{' '}
            <a href={appLink('host', '/new')} className="font-bold text-white underline underline-offset-4 decoration-brand-400 hover:decoration-white">
              Put it up before we open
            </a>{' '}
            — listings go live the day we do.
          </p>
        </div>
      </main>

      <footer className="px-5 sm:px-8 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} BookYourGetaway. Nature &amp; luxury stays across India.
      </footer>
    </div>
  )
}

/** The clock. Ticks once a second, and says so out loud only when it is nearly done. */
function Countdown({ at, when }: { at: number; when: string }) {
  const [left, setLeft] = useState<TimeLeft>(() => timeLeft(at))
  useEffect(() => {
    const tick = window.setInterval(() => setLeft(timeLeft(at)), 1000)
    return () => window.clearInterval(tick)
  }, [at])

  // The second a visitor's clock passes the opening moment, let them in rather than make them reload.
  useEffect(() => { if (left.done) window.location.reload() }, [left.done])

  const parts: [number, string][] = [[left.days, 'days'], [left.hours, 'hours'], [left.minutes, 'minutes'], [left.seconds, 'seconds']]
  return (
    <div className="animate-fade-up [animation-delay:240ms] mt-11">
      {/*
        * Read out as one sentence rather than four numbers a screen reader would announce every
        * second. `aria-hidden` on the digits, a polite live region on the days alone.
        */}
      <ul className="flex justify-center gap-2.5 sm:gap-4" aria-hidden="true">
        {parts.map(([value, label]) => (
          <li key={label} className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl w-[4.75rem] sm:w-28 py-3.5 sm:py-5">
            <span className="block text-2xl sm:text-4xl font-extrabold tabular-nums tracking-tight">{String(value).padStart(2, '0')}</span>
            <span className="block mt-0.5 text-[10px] sm:text-[11px] uppercase tracking-widest text-slate-400 font-bold">{label}</span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {left.days > 0 ? `${left.days} days until we open.` : 'We open today.'}
      </p>
      {when && <p className="mt-5 text-sm text-slate-400">Opening {when} IST</p>}
    </div>
  )
}

/**
 * "Tell me when you open." It goes to the control centre's Messages alongside every other enquiry,
 * because a one-off mailing list that nobody remembers to read is worse than no list at all.
 */
function Notify() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const done = useRef<HTMLParagraphElement>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setState('sending')
    try {
      await api.contact({ name, email, topic: 'Tell me when you open', message: 'Asked to hear from us when BookYourGetaway opens.' })
      setState('done')
      window.setTimeout(() => done.current?.focus(), 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not send. Try again in a moment.')
      setState('idle')
    }
  }

  if (state === 'done') {
    return (
      <p ref={done} tabIndex={-1} className="animate-fade-up mt-11 inline-flex items-center gap-2.5 bg-brand-500/15 border border-brand-400/40 text-brand-50 rounded-2xl px-5 py-3.5 text-sm font-semibold">
        <i className="fa-solid fa-circle-check text-brand-400" aria-hidden="true"></i>
        Thank you — we will write to you the day we open.
      </p>
    )
  }

  const field = 'w-full bg-white/10 border border-white/20 rounded-xl px-4 py-3 text-sm text-white placeholder:text-slate-400 focus:bg-white/15 focus:border-white/40 outline-none transition'
  return (
    <form onSubmit={submit} className="animate-fade-up [animation-delay:320ms] mt-11 max-w-xl mx-auto text-left">
      <p className="text-center text-sm text-slate-300 mb-4">Leave your name and we will write once, on the day we open.</p>
      <div className="flex flex-col sm:flex-row gap-2.5">
        <label className="sr-only" htmlFor="notify-name">Your name</label>
        <input id="notify-name" className={`${field} sm:w-44`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" required maxLength={80} />
        <label className="sr-only" htmlFor="notify-email">Your email</label>
        <input id="notify-email" type="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
        <button type="submit" disabled={state === 'sending'} className="shrink-0 bg-brand-600 hover:bg-brand-500 disabled:opacity-60 text-white font-bold py-3 px-6 rounded-xl text-sm transition">
          {state === 'sending' ? 'Sending…' : 'Tell me'}
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-rose-300" role="alert">{error}</p>}
      <p className="mt-3 text-center text-xs text-slate-500">One email, about the opening. Nothing else, ever.</p>
    </form>
  )
}
