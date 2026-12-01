import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { defaultClientPlans, formatPrice, images, type AboutStats, type ContentPage } from '@meridian/shared'
import { api, appLink } from '@meridian/shared/client'
import { useDocumentTitle, useMetaDescription, useSocialMeta } from '../lib/useDocumentTitle'

// Investors & partnerships (/investors).
//
// Everything with a number on this page is read from the platform as it stands right now, or is a
// price we actually charge. Nothing here is a projection, and there is no funding history, revenue
// figure or growth rate on it, because inventing one is the fastest way to lose the reader you
// wrote the page for. Where we have nothing to show yet, the page says so.

const PARTNER_TOPIC = encodeURIComponent('Partnerships & investors')

/** The one sentence this page used to be, in any of the names the platform has traded under. */
const isOldStub = (text: string) => /use the contact form and choose/i.test(text)

export function Investors() {
  const [stats, setStats] = useState<AboutStats | null>(null)
  // Anything the control centre has written on the "investors" page is shown below the sections
  // built in here, so editing it is not a dead end for whoever opens that editor.
  const [written, setWritten] = useState<ContentPage | null>(null)
  useDocumentTitle('Investors & partnerships')
  useMetaDescription('BookYourGetaway is a subscription marketplace for India’s independent nature stays: each owner gets a website of their own, and keeps their commission. Talk to us about investing or partnering.')
  useSocialMeta({
    title: 'Investors & partnerships — BookYourGetaway',
    description: 'A subscription marketplace for India’s independent nature stays. How the business works, what is built, and how to work with us.',
  })

  useEffect(() => {
    let live = true
    api.about().then((r) => { if (live) setStats(r.stats) }).catch(() => {})
    // There is no such page on a new site, and that is the ordinary case rather than a failure.
    api.page('investors').then((r) => { if (live) setWritten(r.page) }).catch(() => {})
    return () => { live = false }
  }, [])

  const paid = defaultClientPlans.filter((p) => p.pricePerYear > 0)
  // Until 0.51.0 this was a stub whose one section said "use the contact form", which the band at
  // the foot of this page already does, and better. A site that still has those words stored does
  // not want them repeated here; anything an admin has actually written instead is shown.
  const extra = (written?.sections ?? []).filter((section) =>
    section.body.some((paragraph) => paragraph.trim().length > 20) && !section.body.some(isOldStub))

  return (
    <div className="bg-white">
      <Hero />
      <SectionNav />

      {/* ── Where we are today ─────────────────────────────────────────────── */}
      <Band id="today" eyebrow="Where we are today" title="Read live from the platform, this minute">
        <p className="text-sm text-slate-600 max-w-2xl">
          These are not projections and not a pitch deck's best quarter. They are what the platform holds right now,
          counted the moment you opened this page. If a figure is small, it is small.
        </p>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mt-8">
          <Figure value={stats?.liveStays} label="Live stays" hint="listed and bookable" />
          <Figure value={stats?.hosts} label="Owners" hint="with a live listing" />
          <Figure value={stats?.destinations} label="Destinations" hint="towns and cities" />
          <Figure value={stats?.states} label="States" hint="across India" />
        </dl>
        <p className="text-xs text-slate-500 mt-6">
          We are early. There is no funding history, revenue figure or growth rate on this page because we would rather
          show you the product and the model and let you ask for the rest directly.
        </p>
      </Band>

      {/* ── The problem ────────────────────────────────────────────────────── */}
      <Band id="problem" eyebrow="The problem" title="The owner does the work. The platform keeps the relationship." tone="slate">
        <div className="grid md:grid-cols-3 gap-6 mt-8">
          <Card icon="house-chimney" title="Supply is independent and scattered">
            India's farmstays, forest cottages, homestays and small resorts are run by families and individuals, not
            chains. They are hard to find, hard to compare, and rarely have a web presence of their own.
          </Card>
          <Card icon="indian-rupee-sign" title="Commission is charged on every booking, for ever">
            A marketplace takes a cut of each stay the owner fills, including the guests who came back on their own.
            The better the owner does, the more the arrangement costs them.
          </Card>
          <Card icon="globe" title="The guest belongs to the platform">
            A returning guest still books through the marketplace, because the owner has nowhere else to send them.
            The owner never builds anything of their own.
          </Card>
        </div>
      </Band>

      {/* ── The model ──────────────────────────────────────────────────────── */}
      <Band id="model" eyebrow="The business" title="Two revenue lines, and the owner chooses which one they are on">
        <p className="text-sm text-slate-600 max-w-2xl">
          Every owner gets a website of their own at their own address, carrying their name and their words, with our
          booking engine behind it. What they pay depends on whether they want us to take a commission or not.
        </p>

        <div className="grid md:grid-cols-2 gap-6 mt-8">
          <div className="rounded-3xl border border-slate-200 p-6">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Line one</p>
            <h3 className="text-lg font-extrabold text-slate-900 mt-1">Annual subscriptions</h3>
            <p className="text-sm text-slate-600 mt-2">
              Paid once a year, in advance. A paying owner pays <span className="font-bold text-slate-900">no commission at all</span> for
              that year — they keep the whole value of every booking, including the ones we send them.
            </p>
            <ul className="mt-5 space-y-3">
              {paid.map((plan) => (
                <li key={plan.id} className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-3">
                  <span className="min-w-0">
                    <span className="block font-bold text-sm text-slate-900">{plan.name}</span>
                    <span className="block text-xs text-slate-500">{plan.tagline}</span>
                  </span>
                  <span className="shrink-0 font-extrabold text-slate-900 tabular-nums">
                    {formatPrice(plan.pricePerYear)}<span className="text-xs font-normal text-slate-400">/yr</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500 mt-4">Current published pricing. Revenue is recognised across the year it covers.</p>
          </div>

          <div className="rounded-3xl border border-slate-200 p-6">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Line two</p>
            <h3 className="text-lg font-extrabold text-slate-900 mt-1">Commission, on the free plan only</h3>
            <p className="text-sm text-slate-600 mt-2">
              An owner who pays nothing still gets a listing, a website and the whole booking system. We take a
              commission on what they sell through us, at a rate they are shown before they list.
            </p>
            <div className="mt-5 space-y-3 text-sm text-slate-600">
              <p className="border-t border-slate-100 pt-3">
                <span className="font-bold text-slate-900">It is a funnel, not a floor.</span> The free plan is how an
                owner starts, and the moment their bookings are worth more than the subscription, paying is the
                cheaper choice. The pricing is built so that it is.
              </p>
              <p className="border-t border-slate-100 pt-3">
                <span className="font-bold text-slate-900">Both lines are already running.</span> Subscriptions,
                commission, payouts and GST invoicing are live in the product, not on a roadmap.
              </p>
            </div>
          </div>
        </div>
      </Band>

      {/* ── What is built ──────────────────────────────────────────────────── */}
      <Band id="built" eyebrow="The product" title="What is already running" tone="slate">
        <p className="text-sm text-slate-600 max-w-2xl">
          Everything listed here is in the product today and can be demonstrated. We have deliberately not listed
          anything that is planned.
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-8">
          <Card icon="magnifying-glass" title="The marketplace">
            Search by destination, dates and guests, with only genuinely free stays shown. Instant booking for stays we
            manage; request-to-book for owner-run ones, with the money held and released only if the owner accepts.
          </Card>
          <Card icon="globe" title="A website for every owner">
            Their logo, their words, their policies, at <span className="font-mono text-xs">their-name.bookyourgetaway.in</span> or
            their own domain, with free SSL. Paid tiers add a drag-and-drop editor for the page.
          </Card>
          <Card icon="rotate" title="Two-way calendar sync">
            iCalendar in both directions with Airbnb, Booking.com, Vrbo, Agoda and the rest, so the same night cannot
            be sold twice — and clashes are surfaced to the owner when another platform takes a date.
          </Card>
          <Card icon="book-open" title="GST invoicing, under the owner's own registration">
            The property belongs to the owner, so the tax invoice comes from them. Registered owners invoice their own
            guests under their own GSTIN; unregistered ones fall back to ours. Gapless numbering, credit notes on refunds.
          </Card>
          <Card icon="wallet" title="Payments and payouts">
            UPI, cards and net banking through Razorpay. Commission split, hold periods and owner payouts are worked
            out and tracked per booking.
          </Card>
          <Card icon="chart-line" title="Analytics for both sides">
            First-party visit counting that keeps nothing about a person, joined with real bookings and payments —
            for us across the whole platform, and for each owner on their own stays.
          </Card>
        </div>
      </Band>

      {/* ── Partnerships ───────────────────────────────────────────────────── */}
      <Band id="partners" eyebrow="Partnerships" title="Four ways to work with us">
        <div className="grid md:grid-cols-2 gap-6 mt-8">
          <Track
            icon="house-circle-check"
            title="Property groups and managers"
            who="You run several stays, or manage them for their owners."
            what="Bulk onboarding, one portal across every property, your own branding on each site, and a commission-free arrangement from day one. If you already have a channel manager, our calendar sync sits alongside it."
          />
          <Track
            icon="handshake"
            title="Travel agents and tour operators"
            who="You put together itineraries and need stays you can trust."
            what="Verified, inspected properties with real photographs and a named owner at the end of a phone. Talk to us about agent rates and allocations — this is the track we are keenest to build out next."
          />
          <Track
            icon="building-columns"
            title="Tourism boards and rural development"
            who="You want visitors spread beyond the obvious towns."
            what="Our supply is rural and family-run by definition. We can surface a region, bring its owners online with a website each, and report on what the traffic and the bookings actually did."
          />
          <Track
            icon="screwdriver-wrench"
            title="Technology and payments"
            who="You build channel managers, PMS, payment rails or distribution."
            what="We speak iCalendar today and would rather integrate properly than scrape. If you have an API worth connecting to, we are a small and fast team to work with."
          />
        </div>
      </Band>

      {/* ── Honest notes ───────────────────────────────────────────────────── */}
      <Band id="candour" eyebrow="Before you ask" title="What we are not claiming" tone="slate">
        <ul className="space-y-4 mt-8 max-w-3xl">
          <Note heading="We are early.">
            The platform is built and running, and the supply base is small. The figures at the top of this page are
            the real ones, and they will look modest. We would rather you see them than a chart.
          </Note>
          <Note heading="The numbers you actually want are not on a public page.">
            Revenue, bookings, retention, unit economics and the cap table are all things we are happy to walk through —
            with someone we are talking to, under an NDA if you prefer.
          </Note>
          <Note heading="Nothing here is an offer.">
            This page describes a business. It is not a prospectus, not an offer of securities, and not investment
            advice. Any investment would be documented properly and on its own terms.
          </Note>
        </ul>
      </Band>

      {extra.length > 0 && (
        <Band id="more" eyebrow="From the team" title={written?.title && written.title !== 'Investors' ? written.title : 'More from us'}>
          {written?.intro && <p className="text-sm text-slate-600 max-w-2xl">{written.intro}</p>}
          <div className="mt-8 space-y-6 max-w-3xl">
            {extra.map((section, i) => (
              <div key={i}>
                {section.heading && <h3 className="font-extrabold text-slate-900">{section.heading}</h3>}
                {section.body.map((paragraph, j) => (
                  <p key={j} className="text-sm text-slate-600 leading-relaxed mt-2 whitespace-pre-line">{paragraph}</p>
                ))}
              </div>
            ))}
          </div>
        </Band>
      )}

      {/* ── Contact ────────────────────────────────────────────────────────── */}
      <section className="max-w-[1180px] mx-auto px-5 pb-24">
        <div className="rounded-3xl bg-slate-900 text-white p-8 sm:p-12 text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Let's talk properly</h2>
          <p className="text-sm text-slate-300 mt-3 max-w-xl mx-auto">
            Tell us who you are and what you are interested in, and you will hear back from a person — usually the same
            working day. Investors, partners and anyone who thinks we have got something wrong are all equally welcome.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
            <Link to={`/contact?topic=${PARTNER_TOPIC}`} className="bg-brand-600 hover:bg-brand-500 text-white font-bold py-3.5 px-7 rounded-2xl text-sm transition">
              <i className="fa-solid fa-envelope mr-2" aria-hidden="true"></i>Get in touch
            </Link>
            <Link to="/about" className="bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold py-3.5 px-7 rounded-2xl text-sm transition">
              Read our story
            </Link>
            <a href={appLink('host', '/new')} className="bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold py-3.5 px-7 rounded-2xl text-sm transition">
              See the owner's side
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      <img src={images.farmstay} alt="" className="absolute inset-0 -z-10 w-full h-full object-cover" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/80 via-slate-950/65 to-slate-950/85" />
      <div className="max-w-[1180px] mx-auto px-5 py-24 sm:py-32 text-center text-white animate-fade-in">
        <span className="inline-block text-[11px] font-extrabold uppercase tracking-widest bg-white/10 border border-white/20 backdrop-blur px-4 py-1.5 rounded-full">
          Investors &amp; partnerships
        </span>
        <h1 className="mt-6 text-4xl sm:text-6xl font-extrabold tracking-tight">
          India's nature stays, each with{' '}
          <span className="bg-gradient-to-r from-brand-400 to-brand-yellow-400 bg-clip-text text-transparent">a website of their own</span>
        </h1>
        <p className="mt-5 max-w-2xl mx-auto text-base sm:text-lg text-slate-200">
          We sell independent owners a subscription instead of taking a commission for ever — and give them a real web
          presence for it. Here is how the business works, what is already running, and how to work with us.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <Link to={`/contact?topic=${PARTNER_TOPIC}`} className="bg-brand-600 hover:bg-brand-500 text-white font-bold py-3.5 px-7 rounded-2xl text-sm shadow-lg shadow-brand-900/40 transition">
            Talk to us
          </Link>
          <a href="#model" className="bg-white/10 hover:bg-white/20 border border-white/30 backdrop-blur text-white font-bold py-3.5 px-7 rounded-2xl text-sm transition">
            How the business works
          </a>
        </div>
      </div>
    </section>
  )
}

const SECTIONS = [
  ['today', 'Today'],
  ['problem', 'The problem'],
  ['model', 'The business'],
  ['built', 'The product'],
  ['partners', 'Partnerships'],
  ['candour', 'Before you ask'],
] as const

function SectionNav() {
  return (
    <nav aria-label="On this page" className="sticky top-20 z-20 bg-white/90 backdrop-blur border-b border-slate-100">
      <ul className="max-w-[1180px] mx-auto px-5 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden text-xs font-bold text-slate-600 py-2">
        {SECTIONS.map(([id, label]) => (
          <li key={id}><a href={`#${id}`} className="block whitespace-nowrap px-3 py-2 rounded-full hover:bg-slate-100 hover:text-slate-900">{label}</a></li>
        ))}
      </ul>
    </nav>
  )
}

function Band({ id, eyebrow, title, tone, children }: {
  id: string; eyebrow: string; title: string; tone?: 'slate'; children: React.ReactNode
}) {
  return (
    <section id={id} className={`scroll-mt-32 ${tone === 'slate' ? 'bg-slate-50 border-y border-slate-100' : ''}`}>
      <div className="max-w-[1180px] mx-auto px-5 py-16 sm:py-20">
        <p className="text-[11px] font-extrabold uppercase tracking-widest text-brand-700">{eyebrow}</p>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-2 mb-4 max-w-3xl text-balance">{title}</h2>
        {children}
      </div>
    </section>
  )
}

/** A live figure. Shows a dash until it has actually been read, never a zero standing in for one. */
function Figure({ value, label, hint }: { value: number | undefined; label: string; hint: string }) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
      <dd className="text-3xl font-extrabold text-slate-900 tabular-nums">{value === undefined ? '—' : value.toLocaleString('en-IN')}</dd>
      <dt className="text-sm font-bold text-slate-800 mt-1">{label}</dt>
      <p className="text-xs text-slate-500">{hint}</p>
    </div>
  )
}

function Card({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
      <span className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center mb-4" aria-hidden="true">
        <i className={`fa-solid fa-${icon}`}></i>
      </span>
      <h3 className="font-extrabold text-slate-900 text-sm">{title}</h3>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{children}</p>
    </div>
  )
}

function Track({ icon, title, who, what }: { icon: string; title: string; who: string; what: string }) {
  return (
    <div className="rounded-3xl border border-slate-200 p-6 flex gap-4">
      <span className="w-11 h-11 shrink-0 rounded-2xl bg-brand-600 text-white flex items-center justify-center" aria-hidden="true">
        <i className={`fa-solid fa-${icon}`}></i>
      </span>
      <div className="min-w-0">
        <h3 className="font-extrabold text-slate-900">{title}</h3>
        <p className="text-xs font-semibold text-brand-700 mt-0.5">{who}</p>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">{what}</p>
      </div>
    </div>
  )
}

function Note({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <li className="bg-white rounded-2xl border border-slate-200 p-5">
      <p className="font-bold text-slate-900 text-sm">{heading}</p>
      <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{children}</p>
    </li>
  )
}
