import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { REQUEST_HOURS, images, galleryImages } from '@meridian/shared'
import { appLink } from '@meridian/shared/client'
import { useSite } from '../lib/site'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/*
 * How it works (/how-it-works).
 *
 * This page used to be an admin-editable wall of text. It is now built, because the thing it has
 * to explain is a sequence — search, book, pay, arrive, get your deposit back — and a sequence
 * reads as steps, not paragraphs.
 *
 * Everything here is a promise the code actually keeps, and the numbers are imported rather than
 * typed out: the hours an owner has to answer a request, and the hours a deposit is held for, are
 * the same constants the booking and deposit services run on. Where a figure can be changed in the
 * control centre (commission, for one) this page describes the arrangement and leaves the number
 * out, so it cannot quietly start lying.
 */

export function HowItWorks() {
  const { paymentsOnline, deposits } = useSite()
  useDocumentTitle('How it works')
  // With payments switched off, a guest settles up with the owner at the door and nothing is held.
  const held = paymentsOnline && deposits.enabled

  return (
    <div className="bg-white">
      <Hero />
      <Jump />

      <Steps
        id="guests"
        eyebrow="For guests"
        title="Four steps from an idea to a key"
        lead="No account needed to look. You only sign in when you are ready to book."
        image={images.hero}
        caption={['Every stay is checked', 'by our team before it is listed']}
        captionIcon="shield-halved"
        steps={[
          {
            icon: 'magnifying-glass', title: 'Search for a place and a date',
            body: 'Tell us roughly where, when and how many of you there are. Only stays that are genuinely free on those dates come back — an unavailable place is not shown to be clicked and then taken away. Narrow it down by the kind of stay, the price, or what it has to have.',
          },
          {
            icon: 'image', title: 'Look at it properly before you commit',
            body: 'Photographs, the full list of what is there, where it sits on the map, the house rules, and reviews written only by people who actually stayed. Still unsure whether the farm walk suits a six-year-old? Ask the owner the question before you book, not after.',
          },
          {
            icon: 'calendar-check', title: 'Book it, in one of two ways',
            body: `Some stays confirm the moment you pay. Others go to the owner, who has ${REQUEST_HOURS} hours to say yes — and your money is only taken if they do. Either way you see the full price, the cancellation terms and anything refundable before you pay a rupee.`,
          },
          {
            icon: 'key', title: 'Go, and keep everything in one place',
            body: 'The booking, the address, the owner’s number, the invoice and your cancellation window all live under Trips. Plans change; cancel from the same screen and the page tells you exactly what comes back before you confirm it.',
          },
        ]}
      />

      <Ways />
      <Money held={held} claimHours={deposits.claimHours} />

      <Steps
        id="hosts"
        eyebrow="For owners"
        title="What listing actually involves"
        lead="Anyone with a property can list. There is nothing to pay to put it up."
        image={images.hostBanner}
        caption={['You keep your own calendar', 'and your own house rules']}
        captionIcon="calendar-days"
        flip
        steps={[
          {
            icon: 'pen-to-square', title: 'Put it up',
            body: 'Photographs, an honest description, what the place has, what it costs a night, and where it is. It takes an evening. Add your rules too — pets, parties, who may stay — so the guests who arrive are the ones you expected.',
          },
          {
            icon: 'circle-check', title: 'We read it before anyone else does',
            body: 'Our team checks every new listing, and every later edit, before it goes live. You see where it stands in your dashboard the whole time. It is the same check that lets us tell a guest the listing in front of them is real.',
          },
          {
            icon: 'bolt', title: 'Decide how bookings reach you',
            body: `Let them confirm straight away, or have each one come to you to accept within ${REQUEST_HOURS} hours. Block dates, set a minimum stay, or sync the calendar you already keep elsewhere so one booking closes the date everywhere.`,
          },
          {
            icon: 'wallet', title: 'Get paid, and see why',
            body: 'Earnings appear the moment a guest books, with our commission shown as its own line rather than buried in a net figure — we are paid only when you are. Payouts, invoices and the tax paperwork are all in the host portal.',
          },
        ]}
      />

      <Trust held={held} claimHours={deposits.claimHours} />
      <Questions />
    </div>
  )
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      <img src={galleryImages.mountainDeck} alt="" className="absolute inset-0 -z-10 w-full h-full object-cover" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/80 via-slate-950/60 to-slate-950/85" />
      <div className="max-w-[1180px] mx-auto px-5 py-24 sm:py-32 text-center text-white animate-fade-in">
        <span className="inline-block text-[11px] font-extrabold uppercase tracking-widest bg-white/10 border border-white/20 backdrop-blur px-4 py-1.5 rounded-full">How it works</span>
        <h1 className="mt-6 text-4xl sm:text-6xl font-extrabold tracking-tight">
          Booking a place in the hills{' '}
          <span className="bg-gradient-to-r from-brand-400 to-brand-yellow-400 bg-clip-text text-transparent">should not be the hard part</span>
        </h1>
        <p className="mt-5 max-w-2xl mx-auto text-base sm:text-lg text-slate-200">
          What happens when you book, what you pay and when, what comes back if you cancel, and how an owner gets their money. All of it, on one page, before you have to trust us with anything.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/search" className="bg-brand-600 hover:bg-brand-500 text-white font-bold py-3.5 px-7 rounded-2xl text-sm shadow-lg shadow-brand-900/40 transition">Find a stay</Link>
          <a href={appLink('host', '/new')} className="bg-white/10 hover:bg-white/20 border border-white/30 backdrop-blur text-white font-bold py-3.5 px-7 rounded-2xl text-sm transition">List your property</a>
        </div>
      </div>
    </section>
  )
}

function Jump() {
  const items = [['guests', 'For guests'], ['ways', 'Two ways to book'], ['money', 'The money'], ['hosts', 'For owners'], ['trust', 'Why you can trust it'], ['questions', 'Questions']] as const
  return (
    <nav aria-label="On this page" className="sticky top-20 z-20 bg-white/90 backdrop-blur border-b border-slate-100">
      <ul className="max-w-[1180px] mx-auto px-5 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden text-xs font-bold text-slate-600 py-2">
        {items.map(([id, label]) => (
          <li key={id}><a href={`#${id}`} className="block whitespace-nowrap px-3 py-2 rounded-full hover:bg-slate-100 hover:text-slate-900">{label}</a></li>
        ))}
      </ul>
    </nav>
  )
}

interface Step { icon: string; title: string; body: string }

/** A numbered sequence beside a photograph: the shape both halves of the marketplace are explained in. */
function Steps({ id, eyebrow, title, lead, steps, image, caption, captionIcon, flip }: {
  id: string; eyebrow: string; title: string; lead: string; steps: Step[]
  image: string; caption: [string, string]; captionIcon: string; flip?: boolean
}) {
  return (
    <section id={id} className="scroll-mt-36 max-w-[1180px] mx-auto px-5 py-20">
      <div className="max-w-2xl">
        <span className="text-xs font-extrabold uppercase tracking-widest text-brand-700">{eyebrow}</span>
        <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight text-balance">{title}</h2>
        <p className="mt-4 text-slate-600 font-light text-lg">{lead}</p>
      </div>
      <div className={`mt-12 grid lg:grid-cols-2 gap-12 lg:gap-16 items-start ${flip ? '' : ''}`}>
        <ol className={`space-y-8 ${flip ? 'lg:order-2' : ''}`}>
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-5">
              <span className="shrink-0 relative">
                <span className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center">
                  <i className={`fa-solid fa-${s.icon}`} aria-hidden="true"></i>
                </span>
                <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-extrabold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
              </span>
              <div className="min-w-0">
                <h3 className="font-extrabold text-slate-900">{s.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className={`relative lg:sticky lg:top-36 ${flip ? 'lg:order-1' : ''}`}>
          <img src={image} alt="" className="rounded-3xl shadow-2xl shadow-slate-300 w-full h-72 lg:h-[30rem] object-cover" />
          <div className="absolute -bottom-6 left-4 sm:left-6 right-4 sm:right-auto bg-white rounded-2xl shadow-xl p-4 flex items-center gap-3 border border-slate-100">
            <span className="w-11 h-11 shrink-0 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center"><i className={`fa-solid fa-${captionIcon}`} aria-hidden="true"></i></span>
            <span className="text-sm min-w-0"><span className="block font-extrabold text-slate-900">{caption[0]}</span><span className="text-slate-500 text-xs">{caption[1]}</span></span>
          </div>
        </div>
      </div>
    </section>
  )
}

function Ways() {
  const ways = [
    {
      icon: 'bolt', tone: 'bg-brand-600', label: 'Instant book',
      line: 'Confirmed the moment you pay',
      body: 'The owner has already said yes to anyone who fits the house rules. You pay, the dates are yours, and the address arrives straight away. Most stays work this way.',
    },
    {
      icon: 'clock', tone: 'bg-slate-900', label: 'Request to book',
      line: `The owner answers within ${REQUEST_HOURS} hours`,
      body: `Smaller places, and homes where somebody actually lives, prefer to meet you first. Send the request with a line about your trip. Nothing is taken from your card unless the owner accepts, and if the ${REQUEST_HOURS} hours run out the request simply lapses.`,
    },
  ]
  return (
    <section id="ways" className="scroll-mt-36 bg-slate-50 border-y border-slate-100">
      <div className="max-w-[1180px] mx-auto px-5 py-20">
        <div className="max-w-2xl">
          <span className="text-xs font-extrabold uppercase tracking-widest text-brand-700">Two ways to book</span>
          <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">Which one it is, is on the listing</h2>
          <p className="mt-4 text-slate-600 font-light text-lg">You never have to guess. The stay page says so before you start, and so does the checkout.</p>
        </div>
        <div className="mt-10 grid md:grid-cols-2 gap-6">
          {ways.map((w) => (
            <div key={w.label} className="bg-white rounded-3xl border border-slate-200 p-7 shadow-sm">
              <span className={`w-12 h-12 rounded-2xl ${w.tone} text-white flex items-center justify-center`}><i className={`fa-solid fa-${w.icon}`} aria-hidden="true"></i></span>
              <h3 className="mt-5 text-xl font-extrabold text-slate-900">{w.label}</h3>
              <p className="mt-1 text-sm font-bold text-brand-700">{w.line}</p>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">{w.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Money({ held, claimHours }: { held: boolean; claimHours: number }) {
  const cards = [
    {
      icon: 'indian-rupee-sign', title: 'No booking fee',
      body: 'The price on the listing is the price you pay. We take a commission from the owner when their place is booked, which is why there is nothing added to your side of the bill.',
    },
    {
      icon: 'globe', title: 'Read it in your own currency',
      body: 'Browsing from abroad, you can see every price converted as you go. The payment itself is always in rupees, and the rupee figure is shown beside the converted one so there is no surprise at the card machine.',
    },
    held
      ? {
          icon: 'shield-halved', title: 'A deposit that comes back on its own',
          body: `Where a stay asks for a damage deposit it is taken with your payment and held by us, never handed to the owner. It is returned in full within ${claimHours} hours of check-out unless the owner claims against it — which almost never happens — and if they do, you get to answer before anything is decided.`,
        }
      : {
          icon: 'hand-holding-heart', title: 'Deposits are settled with the owner',
          body: 'Where a stay asks for a damage deposit, you settle it with the owner at check-in and they return it when you leave. The amount is on the listing so there is nothing to find out at the door.',
        },
    {
      icon: 'rotate-left', title: 'Cancelling, in plain figures',
      body: 'Cancel more than 48 hours before check-in and the stay is refunded. Inside 48 hours, everything but the first night comes back. The exact figure is on the screen before you confirm, not in a policy you have to go and find.',
    },
  ]
  return (
    <section id="money" className="scroll-mt-36 max-w-[1180px] mx-auto px-5 py-20">
      <div className="max-w-2xl">
        <span className="text-xs font-extrabold uppercase tracking-widest text-brand-700">The money</span>
        <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">What you pay, and what comes back</h2>
        <p className="mt-4 text-slate-600 font-light text-lg">The part most sites bury. Here it is on the way in.</p>
      </div>
      <ul className="mt-10 grid sm:grid-cols-2 gap-5">
        {cards.map((c) => (
          <li key={c.title} className="rounded-3xl border border-slate-200 p-6 hover:border-brand-200 hover:shadow-lg hover:shadow-slate-100 transition">
            <span className="w-11 h-11 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center"><i className={`fa-solid fa-${c.icon}`} aria-hidden="true"></i></span>
            <h3 className="mt-4 font-extrabold text-slate-900">{c.title}</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{c.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Trust({ held, claimHours }: { held: boolean; claimHours: number }) {
  const points: [string, string, string][] = [
    ['star', 'Reviews come from stays, not from strangers', 'Only a guest who completed a booking can review it, once. There is no way to buy a review here, and no way to leave one for a place you never went to.'],
    ['circle-check', 'A person reads every listing', 'New listings and edits alike are checked by our team before they appear. It is slower than letting anything go live, and it is the reason the photographs match the house.'],
    ['lock', 'We never see your card', 'Payments go straight to the payment gateway. Your card number does not touch our systems, and nothing is stored here that could be taken from us.'],
    held
      ? ['shield-halved', 'We hold the deposit, not the owner', `A damage deposit sits with us for ${claimHours} hours after check-out and goes back by itself. If the owner claims against it they have to say what for, with photographs, and you get to reply before our team decides.`]
      : ['comments', 'Talk to the owner before you book', 'Every listing has a way to ask the owner a question, and the answer arrives before you have paid anything. No question is too small to ask first.'],
  ]
  return (
    <section id="trust" className="scroll-mt-36 bg-slate-900 text-white">
      <div className="max-w-[1180px] mx-auto px-5 py-20">
        <div className="max-w-2xl">
          <span className="text-xs font-extrabold uppercase tracking-widest text-brand-yellow-400">Why you can trust it</span>
          <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight">Four things we will not trade away</h2>
          <p className="mt-4 text-slate-300 font-light text-lg">Booking a stranger’s house takes nerve. These are the parts that make it reasonable.</p>
        </div>
        <ul className="mt-10 grid sm:grid-cols-2 gap-6">
          {points.map(([icon, title, body]) => (
            <li key={title} className="flex gap-4">
              <span className="w-11 h-11 shrink-0 rounded-xl bg-white/10 border border-white/15 text-brand-yellow-400 flex items-center justify-center"><i className={`fa-solid fa-${icon}`} aria-hidden="true"></i></span>
              <div className="min-w-0">
                <h3 className="font-extrabold">{title}</h3>
                <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Questions() {
  const qs: [string, ReactNode][] = [
    ['Do I need an account to look around?', 'No. Search, open any stay, read the reviews and check the price without signing in. You sign in once, by phone, when you are ready to book.'],
    ['When is my card actually charged?', `On an instant booking, when you pay. On a request, only once the owner accepts — if they let the ${REQUEST_HOURS} hours pass, nothing is taken.`],
    ['How do I reach the owner?', 'Ask your question from the listing before booking, and message them from your trip afterwards. Their number is on the booking as soon as it is confirmed.'],
    ['What if something is wrong when I arrive?', <>Tell the owner first — most things are sorted in a phone call. If that does not work, <Link to="/contact" className="font-bold text-brand-700 underline">write to us</Link> and our team will take it up.</>],
    ['Can I list more than one property?', <>Yes, as many as you like, each with its own calendar and prices. <a href={appLink('host', '/new')} className="font-bold text-brand-700 underline">Start with the first one</a>.</>],
    ['Is there anything to pay to list?', 'Nothing to put a property up, and nothing monthly. We take a commission only when a guest books, so we earn when you do.'],
  ]
  return (
    <section id="questions" className="scroll-mt-36 max-w-[1180px] mx-auto px-5 py-20">
      <div className="max-w-2xl">
        <span className="text-xs font-extrabold uppercase tracking-widest text-brand-700">Questions</span>
        <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">The ones we are asked most</h2>
      </div>
      <dl className="mt-10 grid md:grid-cols-2 gap-x-10 gap-y-7">
        {qs.map(([q, a]) => (
          <div key={q}>
            <dt className="font-extrabold text-slate-900 flex gap-2.5">
              <i className="fa-solid fa-circle-question text-brand-600 mt-1 shrink-0" aria-hidden="true"></i>
              <span>{q}</span>
            </dt>
            <dd className="mt-1.5 ml-7 text-sm text-slate-600 leading-relaxed">{a}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-14 rounded-3xl bg-gradient-to-br from-brand-700 to-brand-600 text-white p-8 sm:p-10 text-center">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">That is the whole of it</h2>
        <p className="mt-3 text-brand-50 max-w-xl mx-auto">Somewhere quiet, a price with nothing hidden behind it, and a way back if plans change.</p>
        <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/search" className="bg-white text-brand-700 hover:bg-brand-50 font-bold py-3.5 px-7 rounded-2xl text-sm transition">Find a stay</Link>
          <Link to="/contact" className="bg-white/10 hover:bg-white/20 border border-white/30 font-bold py-3.5 px-7 rounded-2xl text-sm transition">Ask us something</Link>
        </div>
      </div>
    </section>
  )
}
