import { useId, useState, type ReactNode } from 'react'

// The charts behind the Analytics screens, drawn by hand in SVG. There is no charting library
// here on purpose: these are a handful of shapes, and any library able to draw them would be
// larger than every page that uses them put together.
//
// All of them read in both a narrow column and a wide one, carry a text alternative for anyone
// not looking at the picture, and use the brand colours rather than a palette of their own.

const fmtDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export interface TrendPoint {
  date: string
  /** The bars. */
  bars: number
  /** The line over them. */
  line: number
}

interface TrendProps {
  points: TrendPoint[]
  barLabel: string
  lineLabel: string
  /** How to write the line's value, e.g. money. */
  formatLine?: (n: number) => string
  formatBar?: (n: number) => string
  height?: number
}

/**
 * Two measures over time: one as bars, one as a line above them. Hovering, or tabbing to a day,
 * reads that day out above the chart rather than in a floating box a touch screen cannot show.
 */
export function TrendChart({ points, barLabel, lineLabel, formatLine = String, formatBar = String, height = 220 }: TrendProps) {
  const [hover, setHover] = useState<number | null>(null)
  const clip = useId()
  if (!points.length) return null

  const W = 760
  const H = height
  const padL = 44
  const padR = 44
  const padT = 14
  const padB = 26
  const plotW = W - padL - padR
  const plotH = H - padT - padB

  const maxBar = Math.max(...points.map((p) => p.bars), 1)
  const maxLine = Math.max(...points.map((p) => p.line), 1)
  const step = plotW / points.length
  const barW = Math.max(1, Math.min(22, step * 0.55))
  const x = (i: number) => padL + step * i + step / 2
  const yBar = (v: number) => padT + plotH - (v / maxBar) * plotH
  const yLine = (v: number) => padT + plotH - (v / maxLine) * plotH

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${yLine(p.line).toFixed(1)}`).join(' ')
  const area = `${path} L ${x(points.length - 1).toFixed(1)} ${padT + plotH} L ${x(0).toFixed(1)} ${padT + plotH} Z`
  const shown = points[hover ?? points.length - 1]
  // At most a dozen dates along the bottom, however long the range is.
  const labelEvery = Math.max(1, Math.ceil(points.length / 12))

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 mb-3">
        <p className="text-sm font-bold text-slate-900">{fmtDay(shown.date)}</p>
        <p className="text-xs text-slate-600">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-brand-500 mr-1.5 align-middle" aria-hidden="true"></span>
          {barLabel} <span className="font-bold tabular-nums">{formatBar(shown.bars)}</span>
        </p>
        <p className="text-xs text-slate-600">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-brand-yellow-500 mr-1.5 align-middle" aria-hidden="true"></span>
          {lineLabel} <span className="font-bold tabular-nums">{formatLine(shown.line)}</span>
        </p>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
        aria-label={`${barLabel} and ${lineLabel} from ${fmtDay(points[0].date)} to ${fmtDay(points[points.length - 1].date)}`}>
        <defs>
          <linearGradient id={clip} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#eab308" stopOpacity="0.22" />
            <stop offset="1" stopColor="#eab308" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={padL} x2={W - padR} y1={padT + plotH * f} y2={padT + plotH * f} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 8} y={padT + plotH * f + 4} textAnchor="end" className="fill-slate-400" fontSize="10">
              {Math.round(maxBar * (1 - f))}
            </text>
          </g>
        ))}
        {points.map((p, i) => (
          <rect key={p.date} x={x(i) - barW / 2} y={yBar(p.bars)} width={barW} height={Math.max(0, padT + plotH - yBar(p.bars))}
            rx={Math.min(3, barW / 2)} className={hover === i ? 'fill-brand-600' : 'fill-brand-500'} />
        ))}
        <path d={area} fill={`url(#${clip})`} />
        <path d={path} fill="none" stroke="#eab308" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + plotH} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
        )}
        {points.map((p, i) => (
          i % labelEvery === 0 ? (
            <text key={`l${p.date}`} x={x(i)} y={H - 8} textAnchor="middle" className="fill-slate-400" fontSize="10">{fmtDay(p.date)}</text>
          ) : null
        ))}
        {/* One transparent column per day, so a pointer anywhere over it reads that day. */}
        {points.map((p, i) => (
          <rect key={`h${p.date}`} x={padL + step * i} y={padT} width={step} height={plotH} fill="transparent"
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        ))}
      </svg>
    </div>
  )
}

export interface BarRow {
  label: string
  value: number
  share: number
}

/** A ranked list as bars that fill their row. Reads as a table to a screen reader. */
export function BarList({ rows, empty = 'Nothing yet.', format = String, tone = 'brand' }: {
  rows: BarRow[]
  empty?: string
  format?: (n: number) => string
  tone?: 'brand' | 'yellow'
}) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>
  const fill = tone === 'yellow' ? 'bg-brand-yellow-400' : 'bg-brand-500'
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-slate-700" title={r.label}>{r.label}</span>
            <span className="shrink-0 tabular-nums font-bold text-slate-900">
              {format(r.value)} <span className="text-xs font-normal text-slate-400">{r.share}%</span>
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className={`h-full rounded-full ${fill}`} style={{ width: `${Math.max(1.5, r.share)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** A ring split into slices. Used where the parts make a whole, like phones against computers. */
export function DonutChart({ rows, centre, caption }: { rows: BarRow[]; centre?: string; caption?: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">Nothing yet.</p>
  const colours = ['#059669', '#eab308', '#0ea5e9', '#f97316', '#8b5cf6', '#ec4899', '#64748b']
  const R = 54
  const C = 2 * Math.PI * R
  let offset = 0
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 140 140" className="w-32 h-32 shrink-0 -rotate-90" role="img"
        aria-label={rows.map((r) => `${r.label} ${r.share}%`).join(', ')}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="#f1f5f9" strokeWidth="18" />
        {rows.map((r, i) => {
          const length = (r.share / 100) * C
          const dash = `${length} ${C - length}`
          const el = (
            <circle key={r.label} cx="70" cy="70" r={R} fill="none" stroke={colours[i % colours.length]}
              strokeWidth="18" strokeDasharray={dash} strokeDashoffset={-offset} />
          )
          offset += length
          return el
        })}
      </svg>
      <div className="min-w-0 flex-1">
        {centre && <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{centre}</p>}
        {caption && <p className="text-xs text-slate-500 mb-2">{caption}</p>}
        <ul className="space-y-1.5 text-sm">
          {rows.map((r, i) => (
            <li key={r.label} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: colours[i % colours.length] }} aria-hidden="true" />
                <span className="truncate text-slate-700">{r.label}</span>
              </span>
              <span className="shrink-0 tabular-nums font-bold text-slate-900">{r.share}%</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** A headline number with how it compares with the same length of time before it. */
export function MetricCard({ label, value, delta, hint, icon, tone }: {
  label: string
  value: string
  /** Percentage change, or null where there is nothing to compare against. */
  delta?: number | null
  hint?: string
  icon?: string
  tone?: 'brand' | 'plain'
}) {
  const up = (delta ?? 0) > 0
  const flat = delta === 0 || delta === null || delta === undefined
  return (
    <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-sm">
      <p className="text-xs uppercase font-bold text-slate-400 flex items-center gap-2">
        {icon && <i className={`fa-solid fa-${icon} text-slate-300`} aria-hidden="true"></i>}
        {label}
      </p>
      <p className={`text-2xl font-extrabold mt-2 tabular-nums ${tone === 'brand' ? 'text-brand-700' : 'text-slate-900'}`}>{value}</p>
      <p className="text-xs mt-1 flex items-center gap-1.5">
        {!flat && (
          <span className={`font-bold ${up ? 'text-brand-600' : 'text-rose-600'}`}>
            <i className={`fa-solid fa-arrow-${up ? 'up' : 'down'} mr-0.5`} aria-hidden="true"></i>
            {Math.abs(delta!)}%
          </span>
        )}
        <span className="text-slate-500">{hint ?? (flat ? '' : 'vs the period before')}</span>
      </p>
    </div>
  )
}

/** The 7 / 30 / 90 day switch both screens carry. */
export function RangePicker({ value, onChange, options = [7, 30, 90] }: {
  value: number
  onChange: (days: number) => void
  options?: number[]
}) {
  return (
    <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="tablist" aria-label="How far back to look">
      {options.map((days) => (
        <button key={days} type="button" role="tab" aria-selected={value === days} onClick={() => onChange(days)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
            value === days ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}>
          {days} days
        </button>
      ))}
    </div>
  )
}

/** Wraps a chart with its heading and an action, matching the panels' other sections. */
export function ChartPanel({ title, subtitle, action, children }: {
  title: string
  subtitle?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-sm">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
