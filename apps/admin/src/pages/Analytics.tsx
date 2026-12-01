import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  BarList, ChartPanel, DonutChart, ErrorNote, MetricCard, PageHeader, Panel, RangePicker, Spinner, TrendChart,
} from '@meridian/ui'
import { change, formatPrice, type AdminAnalytics } from '@meridian/shared'
import { adminApi } from '@meridian/shared/client'

// Everything the platform knows about itself: who comes to the marketplace, what they look at,
// what it turns into, how the clients compare, and how findable the site is. Visits are our own
// counting; bookings, payments and listings come from the records, so the money is right from day
// one even before a single visit has been counted.

export function Analytics() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState<AdminAnalytics | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    adminApi.analytics(days).then(setData).catch((e) => setError(e.message))
  }
  useEffect(load, [days])

  if (error) return <ErrorNote message={error} onRetry={load} />
  if (!data) return <Spinner />

  const { totals, previous, seo } = data
  const traffic = data.series.map((p) => ({ date: p.date, bars: p.views, line: p.visitors }))
  const trade = data.series.map((p) => ({ date: p.date, bars: p.bookings, line: p.revenue }))

  return (
    <>
      <PageHeader
        eyebrow="Analytics"
        title="Traffic, trade and search"
        description="The marketplace and every client website, from the first visit through to the money."
        action={<RangePicker value={days} onChange={setDays} />}
      />

      {!data.collecting && (
        <div className="mb-8 rounded-2xl p-4 text-sm bg-amber-50 border border-amber-200">
          <p className="font-bold text-amber-900">
            <i className="fa-solid fa-circle-info mr-2" aria-hidden="true"></i>No visits counted yet
          </p>
          <p className="text-xs text-slate-600 mt-1">
            Bookings, payments and listings below are real. Visitor figures fill in from the next person who opens the
            site — counting is switched on under <Link to="/settings" className="font-semibold text-brand-700">Settings → Analytics</Link>.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
        <MetricCard label="Visitors" value={totals.visitors.toLocaleString('en-IN')} delta={change(totals.visitors, previous.visitors)} icon="users" />
        <MetricCard label="Pages viewed" value={totals.views.toLocaleString('en-IN')} delta={change(totals.views, previous.views)} icon="eye" />
        <MetricCard label="Bookings" value={String(totals.bookings)} delta={change(totals.bookings, previous.bookings)} icon="calendar-check" />
        <MetricCard label="Guest payments" value={formatPrice(totals.revenue)} delta={change(totals.revenue, previous.revenue)} icon="indian-rupee-sign" tone="brand" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
        <MetricCard label="Visitors who book" value={totals.conversion === null ? '—' : `${totals.conversion}%`} hint="of everyone who came" icon="bullseye" />
        <MetricCard label="Pages per visitor" value={totals.visitors ? (totals.views / totals.visitors).toFixed(1) : '—'} hint="how far they look" icon="compass" />
        <MetricCard label="On client websites" value={data.acrossClientSites.views.toLocaleString('en-IN')} hint={`${data.acrossClientSites.sites} ${data.acrossClientSites.sites === 1 ? 'site' : 'sites'} with visits`} icon="globe" />
        <MetricCard label="From search" value={seo.searchVisits.toLocaleString('en-IN')} hint="arrived from a search engine" icon="magnifying-glass" />
      </div>

      <div className="space-y-8">
        <ChartPanel title="Traffic over time" subtitle="Bars are pages viewed on the marketplace; the line is how many people.">
          <TrendChart points={traffic} barLabel="Pages viewed" lineLabel="Visitors" />
        </ChartPanel>

        <ChartPanel title="Bookings and money" subtitle="Bars are bookings made; the line is what guests paid, after refunds.">
          <TrendChart points={trade} barLabel="Bookings" lineLabel="Guest payments" formatLine={formatPrice} />
        </ChartPanel>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          <ChartPanel title="Where visitors come from">
            <BarList rows={data.sources} empty="Nobody has arrived yet." />
          </ChartPanel>
          <ChartPanel title="What they are using">
            <DonutChart rows={data.devices} centre={totals.views.toLocaleString('en-IN')} caption="pages viewed" />
          </ChartPanel>
        </div>

        <ChartPanel title="Busiest pages" subtitle="On the marketplace itself.">
          <BarList rows={data.topPages} empty="No pages have been opened yet." tone="yellow" />
        </ChartPanel>

        <Panel title="Listings" subtitle="Looked at most, and what each one actually booked."
          action={<Link to="/listings" className="text-xs font-bold text-brand-600">All listings →</Link>}>
          <Table
            head={['Listing', 'Views', 'Bookings', 'Of views', 'Guest payments']}
            empty="No listings yet."
            rows={data.listings.map((l) => [
              <Link key="t" to="/listings" className="font-semibold text-slate-900 hover:underline block truncate max-w-[18rem]">{l.title}</Link>,
              l.views.toLocaleString('en-IN'),
              String(l.bookings),
              l.conversion === null ? '—' : `${l.conversion}%`,
              formatPrice(l.revenue),
            ])}
          />
        </Panel>

        <Panel title="Clients" subtitle="Ranked by what they earned over this period."
          action={<Link to="/client-sites" className="text-xs font-bold text-brand-600">Client websites →</Link>}>
          <Table
            head={['Client', 'Their website', 'Listings', 'Visitors', 'Bookings', 'Guest payments']}
            empty="No clients yet."
            rows={data.clients.map((c) => [
              <Link key="n" to={`/users/${c.hostId}`} className="font-semibold text-slate-900 hover:underline">{c.name}</Link>,
              c.site ? <span key="s" className="font-mono text-xs text-slate-500">{c.site}</span> : <span key="s" className="text-xs text-slate-400">—</span>,
              String(c.listings),
              c.visitors.toLocaleString('en-IN'),
              String(c.bookings),
              formatPrice(c.revenue),
            ])}
          />
        </Panel>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          <Panel title="Search engines" subtitle="How findable the marketplace is right now.">
            <dl className="divide-y divide-slate-100 text-sm">
              <Row label="Addresses in sitemap.xml" value={seo.sitemapUrls.toLocaleString('en-IN')} />
              <Row label="Live listings" value={String(seo.liveListings)} />
              <Row label="Published pages" value={String(seo.publishedPages)}
                hint={seo.draftPages ? `${seo.draftPages} still in draft, so invisible` : undefined} />
              <Row label="Listings with a thin description" value={String(seo.thinDescriptions)}
                tone={seo.thinDescriptions ? 'warn' : 'ok'} hint="under 200 characters is little for a search engine to read" />
              <Row label="Listings with no photo" value={String(seo.withoutPhotos)}
                tone={seo.withoutPhotos ? 'warn' : 'ok'} hint="these are left out of image search" />
              <Row label="Search Console" value={seo.searchConsoleVerified ? 'Verified' : 'Not set up'}
                tone={seo.searchConsoleVerified ? 'ok' : 'warn'} />
            </dl>
            <div className="mt-4">
              <p className="text-[10px] uppercase font-bold text-slate-400 mb-2">Which engines sent them</p>
              <BarList rows={seo.engines} empty="No search traffic counted yet." />
            </div>
          </Panel>

          <Panel title="Attached reporting" subtitle="Google and Meta, alongside our own counting."
            action={<Link to="/settings" className="text-xs font-bold text-brand-600">Settings →</Link>}>
            <ul className="space-y-3 text-sm">
              <Attached on={data.integrations.ga4} name="Google Analytics 4"
                note="Audience, acquisition and behaviour reports, and anything you build on them." />
              <Attached on={data.integrations.metaPixel} name="Meta pixel"
                note="Facebook and Instagram ad reporting, audiences and retargeting." />
              <Attached on={data.integrations.gtm} name="Google Tag Manager"
                note="Run any other tag from one container without another release." />
              <Attached on={data.integrations.searchConsole} name="Search Console"
                note="The words people searched before they arrived, and which pages are indexed." />
            </ul>
            <p className="text-xs text-slate-500 mt-4">
              Attach these under <Link to="/settings" className="font-semibold text-brand-700">Settings → Analytics</Link>.
              They load only once an id is saved, and the charts above work whether or not any of them is switched on.
            </p>
          </Panel>
        </div>
      </div>
    </>
  )
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>
  return (
    <div className="overflow-x-auto -mx-6 sm:-mx-8 px-6 sm:px-8">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase font-bold text-slate-400 border-b border-slate-100">
            {head.map((h, i) => <th key={h} className={`pb-3 pr-4 ${i === 0 ? '' : 'text-right'}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((cells, r) => (
            <tr key={r}>
              {cells.map((cell, i) => (
                <td key={i} className={`py-3 pr-4 ${i === 0 ? 'min-w-[11rem]' : 'text-right tabular-nums'} ${i === cells.length - 1 ? 'font-bold' : ''}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Row({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'ok' | 'warn' }) {
  return (
    <div className="py-3 flex items-start justify-between gap-4 first:pt-0">
      <dt className="text-slate-600 min-w-0">
        {label}
        {hint && <span className="block text-xs text-slate-400">{hint}</span>}
      </dt>
      <dd className={`font-bold tabular-nums shrink-0 ${tone === 'warn' ? 'text-amber-600' : tone === 'ok' ? 'text-brand-700' : 'text-slate-900'}`}>{value}</dd>
    </div>
  )
}

function Attached({ on, name, note }: { on: boolean; name: string; note: string }) {
  return (
    <li className={`flex items-start gap-3 p-4 rounded-2xl border ${on ? 'border-brand-200 bg-brand-50/50' : 'border-slate-200'}`}>
      <i className={`fa-solid fa-${on ? 'circle-check text-brand-600' : 'minus text-slate-300'} mt-0.5`} aria-hidden="true"></i>
      <span className="min-w-0">
        <span className="block font-bold text-slate-900">{name}</span>
        <span className="block text-xs text-slate-500">{on ? note : 'Not attached.'}</span>
      </span>
    </li>
  )
}
