import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  BarList, ChartPanel, DonutChart, EmptyState, ErrorNote, MetricCard, PageHeader, Panel, RangePicker, Spinner, TrendChart,
} from '@meridian/ui'
import { change, formatPrice, type AnalyticsReport } from '@meridian/shared'
import { hostApi } from '@meridian/shared/client'

// What the client's own website and listings are doing. Visits are counted by us; the bookings
// and the money come from their own records, so the money charts are right from the first day
// even before a single visit has been counted.

export function Analytics() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState<AnalyticsReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    hostApi.analytics(days).then(setData).catch((e) => setError(e.message))
  }
  useEffect(load, [days])

  if (error) return <ErrorNote message={error} onRetry={load} />
  if (!data) return <Spinner />

  const { totals, previous } = data
  const views = data.series.map((p) => ({ date: p.date, bars: p.views, line: p.visitors }))
  const money = data.series.map((p) => ({ date: p.date, bars: p.bookings, line: p.revenue }))
  const booked = data.listings.filter((l) => l.bookings > 0)

  return (
    <>
      <PageHeader
        eyebrow="Analytics"
        title="How your website is doing"
        description="Visits to your own site, which stays people look at, and what it all turns into."
        action={<RangePicker value={days} onChange={setDays} />}
      />

      {!data.collecting && (
        <div className="mb-8 rounded-2xl p-4 text-sm bg-amber-50 border border-amber-200">
          <p className="font-bold text-amber-900">
            <i className="fa-solid fa-circle-info mr-2" aria-hidden="true"></i>Visit counting has not started yet
          </p>
          <p className="text-xs text-slate-600 mt-1">
            Your bookings and payments below are real. The visitor figures stay at zero until your website is live and
            someone opens it — or until counting is switched on for the platform.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
        <MetricCard label="Visitors" value={totals.visitors.toLocaleString('en-IN')} delta={change(totals.visitors, previous.visitors)} icon="users" />
        <MetricCard label="Pages viewed" value={totals.views.toLocaleString('en-IN')} delta={change(totals.views, previous.views)} icon="eye" />
        <MetricCard label="Bookings" value={String(totals.bookings)} delta={change(totals.bookings, previous.bookings)} icon="calendar-check" />
        <MetricCard label="Guest payments" value={formatPrice(totals.revenue)} delta={change(totals.revenue, previous.revenue)} icon="indian-rupee-sign" tone="brand" />
      </div>

      <div className="space-y-8">
        <ChartPanel title="Visitors over time" subtitle="Bars are pages viewed; the line is how many people.">
          <TrendChart points={views} barLabel="Pages viewed" lineLabel="Visitors" />
        </ChartPanel>

        <ChartPanel title="Bookings and money" subtitle="Bars are bookings made; the line is what guests paid, after refunds.">
          <TrendChart points={money} barLabel="Bookings" lineLabel="Guest payments" formatLine={formatPrice} />
        </ChartPanel>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          <ChartPanel title="Where your visitors came from">
            <BarList rows={data.sources} empty="Nobody has arrived yet." />
          </ChartPanel>
          <ChartPanel title="What they were using">
            <DonutChart rows={data.devices} centre={totals.views.toLocaleString('en-IN')} caption="pages viewed" />
          </ChartPanel>
        </div>

        <ChartPanel title="Most looked at on your site" subtitle="The pages of your own website, busiest first.">
          <BarList rows={data.topPages} empty="No pages have been opened yet." tone="yellow" />
        </ChartPanel>

        <Panel title="Your stays" subtitle="How often each one is looked at — on your own website and on the BookYourGetaway marketplace — and how often that becomes a booking.">
          {data.listings.length === 0 ? (
            <EmptyState icon="house-chimney" title="No listings yet"
              body="Add a stay and its visits and bookings appear here."
              action={<Link to="/new" className="bg-brand-600 text-white text-xs font-bold py-3 px-6 rounded-2xl">Add a listing</Link>} />
          ) : (
            <div className="overflow-x-auto -mx-5 sm:-mx-8 px-5 sm:px-8">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase font-bold text-slate-400 border-b border-slate-100">
                    <th className="pb-3 pr-4">Stay</th>
                    <th className="pb-3 pr-4 text-right">Views</th>
                    <th className="pb-3 pr-4 text-right">Bookings</th>
                    <th className="pb-3 pr-4 text-right">Of views</th>
                    <th className="pb-3 text-right">Guest payments</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.listings.map((l) => (
                    <tr key={l.id}>
                      <td className="py-3 pr-4 font-semibold text-slate-900 min-w-[12rem]">
                        <span className="block truncate max-w-[18rem]">{l.title}</span>
                      </td>
                      <td className="py-3 pr-4 text-right tabular-nums">{l.views.toLocaleString('en-IN')}</td>
                      <td className="py-3 pr-4 text-right tabular-nums">{l.bookings}</td>
                      <td className="py-3 pr-4 text-right tabular-nums text-slate-500">{l.conversion === null ? '—' : `${l.conversion}%`}</td>
                      <td className="py-3 text-right tabular-nums font-bold">{formatPrice(l.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {booked.length > 0 && (
            <p className="text-xs text-slate-500 mt-4">
              <i className="fa-solid fa-lightbulb mr-1.5 text-brand-yellow-500" aria-hidden="true"></i>
              A stay with many views and few bookings usually needs better photos or a clearer price, not more visitors.
            </p>
          )}
        </Panel>

        <Panel title="Your own Google and Meta reports" subtitle="Attached by the BookYourGetaway team for the whole platform.">
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <Attached on={data.integrations.ga4} name="Google Analytics" note="Audience, acquisition and behaviour reports in GA4." />
            <Attached on={data.integrations.metaPixel} name="Meta pixel" note="Facebook and Instagram ad reporting and retargeting." />
            <Attached on={data.integrations.gtm} name="Google Tag Manager" note="Any other tag, run from one container." />
            <Attached on={data.integrations.searchConsole} name="Search Console" note="What people searched for before they arrived." />
          </ul>
          <p className="text-xs text-slate-500 mt-4">
            These are set once for the whole platform. If you want your own property in Google Analytics or your own
            Meta pixel on your website, send us the id from the Help page and we will attach it to your site.
          </p>
        </Panel>
      </div>
    </>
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
