import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ErrorNote, PageHeader, Panel, Spinner } from '@meridian/ui'
import { BASE_CURRENCY, CURRENCIES, PAYOUT_SCHEDULES, beforeLaunch, demoSummary, hasDemoData, launchWhen, previewLink, ratesAge, type DemoInventory, type AnalyticsSettings, type CurrencySettings, type DepositSettings, type LaunchSettings, type CommissionRates, type IntegrationStatus, type PaymentSettingsView, type PayoutSettings, type PromotionSettings, type ServiceCheck, type SignInSettings, type UploadSettings } from '@meridian/shared'
import { ApiError, adminApi, appUrls } from '@meridian/shared/client'

const SERVICES: [key: keyof IntegrationStatus['services'], label: string, detail: string][] = [
  ['firestore', 'Firestore', 'The database: listings, bookings, users, content'],
  ['auth', 'Authentication', 'Google and phone sign-in'],
  ['storage', 'Storage', 'Uploaded photos'],
]

export function Settings() {
  const [status, setStatus] = useState<IntegrationStatus | null>(null)
  const [signIn, setSignIn] = useState<SignInSettings | null>(null)
  const [uploads, setUploads] = useState<UploadSettings | null>(null)
  const [commission, setCommission] = useState<CommissionRates | null>(null)
  const [promotions, setPromotions] = useState<PromotionSettings | null>(null)
  const [payouts, setPayouts] = useState<PayoutSettings | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsSettings | null>(null)
  const [deposits, setDeposits] = useState<DepositSettings | null>(null)
  const [launch, setLaunch] = useState<LaunchSettings | null>(null)
  const [demoReset, setDemoReset] = useState(false)
  const [demoFound, setDemoFound] = useState<DemoInventory | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    adminApi.demo().then((d) => { setDemoReset(d.resetAllowed); setDemoFound(d.found) }).catch(() => {})
    Promise.all([adminApi.integrations(), adminApi.settings()])
      .then(([s, settings]) => {
        setStatus(s)
        setSignIn(settings.signIn)
        setUploads(settings.uploads)
        setCommission(settings.commission)
        setPromotions(settings.promotions)
        setPayouts(settings.payouts)
        setAnalytics(settings.analytics)
        setDeposits(settings.deposits)
        setLaunch(settings.launch)
      })
      .catch((e) => setError(e.message))
  }
  useEffect(load, [])

  if (error && !status) return <ErrorNote message={error} onRetry={load} />
  if (!status || !signIn || !uploads || !commission || !promotions || !payouts || !analytics || !deposits || !launch) return <Spinner />

  const modeLabel = { emulator: 'Local emulator (development)', live: 'Live Firebase project', unconfigured: 'Not connected' }[status.mode]

  return (
    <>
      <PageHeader title="Settings" description="Payments, commission, Firebase connection, sign-in methods and uploads. Changes apply to the website and host portal straight away." />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 mb-8">
        <PaymentsPanel />
        <div className="space-y-8">
          <SettingsForm title="Commission & convenience fee" save={() => adminApi.saveCommission(commission)}>
            <p className="text-sm text-slate-500">BookYourGetaway’s share of each booking, taken from the host’s payout. Guests pay no booking fee. New rates apply to new bookings only.</p>
            <div className="grid grid-cols-2 gap-4">
              <PercentField id="managed-pct" label="Managed properties" detail="Run and maintained by BookYourGetaway · instant booking" value={commission.managedPct} onChange={(managedPct) => setCommission({ ...commission, managedPct })} />
              <PercentField id="self-pct" label="Self-managed properties" detail="Run by the host · request to book" value={commission.selfPct} onChange={(selfPct) => setCommission({ ...commission, selfPct })} />
            </div>
            <p className="text-xs text-slate-500">Set each listing’s type on the Listings page.</p>
            <div className="pt-4 border-t border-slate-100">
              <PercentField id="cancel-fee-pct" label="Convenience fee" detail="Kept from every cancellation, whenever it happens"
                value={commission.cancellationFeePct} onChange={(cancellationFeePct) => setCommission({ ...commission, cancellationFeePct })} />
              <p className="text-xs text-slate-500 mt-2">
                Earned as soon as a booking is paid. A guest who cancels gets back what the cancellation policy allows, but never more than the total minus this fee.
                The booking keeps the fee that applied on the day it was made.
              </p>
            </div>
          </SettingsForm>
          <SettingsForm title="Host payouts" save={() => adminApi.savePayoutSettings(payouts)}>
            <p className="text-sm text-slate-500">When a host's earnings become payable, and how often you send them. BookYourGetaway never moves money on its own — your team makes each transfer.</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="hold-days" className="block text-xs font-bold uppercase text-slate-500 mb-1">Hold after check-out</label>
                <select id="hold-days" value={payouts.holdDays} onChange={(e) => setPayouts({ ...payouts, holdDays: Number(e.target.value) })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-semibold">
                  {[0, 1, 2, 3, 5, 7, 14].map((d) => <option key={d} value={d}>{d === 0 ? 'No hold' : `${d} day${d === 1 ? '' : 's'}`}</option>)}
                </select>
                <p className="text-xs text-slate-500 mt-1">Covers late cancellations and complaints.</p>
              </div>
              <div>
                <label htmlFor="min-payout" className="block text-xs font-bold uppercase text-slate-500 mb-1">Smallest payout</label>
                <div className="flex items-center">
                  <span className="px-3 py-2.5 bg-slate-100 border border-r-0 border-slate-200 rounded-l-xl text-sm text-slate-600">₹</span>
                  <input id="min-payout" type="number" min={0} step="any" value={payouts.minimumPayout}
                    onChange={(e) => setPayouts({ ...payouts, minimumPayout: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-r-xl p-2.5 text-sm font-semibold focus:outline-none focus:border-brand-500" />
                </div>
                <p className="text-xs text-slate-500 mt-1">Smaller amounts wait for the next booking.</p>
              </div>
            </div>
            <div>
              <label htmlFor="payout-schedule" className="block text-xs font-bold uppercase text-slate-500 mb-1">How often you pay</label>
              <select id="payout-schedule" value={payouts.schedule} onChange={(e) => setPayouts({ ...payouts, schedule: e.target.value as PayoutSettings['schedule'] })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-semibold">
                {PAYOUT_SCHEDULES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <p className="text-xs text-slate-500 mt-1">{PAYOUT_SCHEDULES.find((s) => s.value === payouts.schedule)?.explain}</p>
            </div>
          </SettingsForm>

          <LaunchPanel launch={launch} setLaunch={setLaunch} demo={demoFound} onDemoCleared={setDemoFound} />

          <SettingsForm title="Damage deposits" save={() => adminApi.saveDeposits(deposits)}>
            <p className="text-sm text-slate-500">
              A deposit a listing asks for is taken with the guest's payment and held by us, never by the owner. It goes
              back in full when the window below closes with no claim — which is almost every stay. Nothing here is
              revenue: deposits carry no commission and no GST, and never reach a payout unless a claim is upheld.
            </p>

            <Toggle
              label="Hold deposits online" checked={deposits.enabled}
              detail="Off puts deposits back to cash between the guest and the owner at check-in. Deposits already held are still seen through to their end."
              onChange={(enabled) => setDeposits({ ...deposits, enabled })}
            />

            <div>
              <label htmlFor="deposit-hours" className="block text-xs font-bold uppercase text-slate-500">Window to claim</label>
              <div className="flex items-center mt-1">
                <input id="deposit-hours" type="number" min={12} max={336} value={deposits.claimHours}
                  onChange={(e) => setDeposits({ ...deposits, claimHours: Number(e.target.value) })}
                  className="w-24 bg-slate-50 border border-slate-200 rounded-l-xl p-2.5 text-sm font-semibold focus:outline-none focus:border-brand-500" />
                <span className="px-3 py-2.5 bg-slate-100 border border-l-0 border-slate-200 rounded-r-xl text-sm text-slate-600">hours after check-out</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Long enough for an owner to walk the rooms, short enough that a guest is not waiting on their own money.
                48 hours is about right; the most allowed is 14 days.
              </p>
            </div>

            <div>
              <label htmlFor="deposit-max" className="block text-xs font-bold uppercase text-slate-500">Most a stay may hold</label>
              <div className="flex items-center mt-1">
                <span className="px-3 py-2.5 bg-slate-100 border border-r-0 border-slate-200 rounded-l-xl text-sm text-slate-600">₹</span>
                <input id="deposit-max" type="number" min={0} max={200000} step={500} value={deposits.maxAmount}
                  onChange={(e) => setDeposits({ ...deposits, maxAmount: Number(e.target.value) })}
                  className="w-32 bg-slate-50 border border-slate-200 rounded-r-xl p-2.5 text-sm font-semibold focus:outline-none focus:border-brand-500" />
              </div>
              <p className="text-xs text-slate-400 mt-1">
                A listing asking for more holds this much instead. It is the guest's money and comes out of their account
                on the day, so a figure that reads as a deterrent costs you the booking.
              </p>
            </div>

            <p className="text-xs text-slate-500">
              Claims owners file land on <Link to="/deposits" className="font-semibold text-brand-700">Deposit claims</Link>.
            </p>
          </SettingsForm>

          <CurrencyPanel />

          <Panel title="Client websites &amp; plans">
            <p className="text-sm text-slate-500">
              Each client can have a website of their own, at their BookYourGetaway address or their own domain, carrying their logo beside yours. What they
              write is checked by your team before it goes public, and what they pay for it is set on its own page.
            </p>
            <div className="flex flex-wrap gap-3 mt-4">
              <Link to="/client-sites" className="inline-block bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold py-2.5 px-5 rounded-xl">
                <i className="fa-solid fa-globe mr-1.5" aria-hidden="true"></i>Client websites
              </Link>
              <Link to="/subscriptions" className="inline-block bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold py-2.5 px-5 rounded-xl">
                <i className="fa-solid fa-wallet mr-1.5" aria-hidden="true"></i>Plans &amp; subscriptions
              </Link>
            </div>
            <p className="text-xs text-slate-500 mt-4">
              The addresses themselves are set up in the hosting, once: see the wildcard domain guide in <span className="font-mono">docs/deployment.md</span>,
              and <Link to="/server" className="font-semibold text-brand-700">Server → Environment</Link> for whether this deployment has what it needs.
            </p>
          </Panel>

          <Panel title="Promotions (host ads)">
            <p className="text-sm text-slate-500">
              What hosts can buy, how far each plan reaches and what it costs now lives on its own page, beside the promotions waiting for your approval.
            </p>
            <Link to="/promotions" className="inline-block mt-4 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold py-2.5 px-5 rounded-xl">
              <i className="fa-solid fa-bullhorn mr-1.5" aria-hidden="true"></i>Promotions &amp; plans
            </Link>
          </Panel>
          {demoReset && <DemoPanel />}
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
        <Panel title="Firebase" action={<button type="button" onClick={load} className="text-xs font-bold text-brand-700"><i className="fa-solid fa-rotate mr-1" aria-hidden="true"></i>Check again</button>}>
          <dl className="grid grid-cols-2 gap-4 text-sm mb-6">
            <div><dt className="text-xs font-bold uppercase text-slate-400">Connection</dt><dd className="font-semibold text-slate-900">{modeLabel}</dd></div>
            <div><dt className="text-xs font-bold uppercase text-slate-400">Project</dt><dd className="font-mono text-slate-900">{status.projectId}</dd></div>
            <div className="col-span-2"><dt className="text-xs font-bold uppercase text-slate-400">Storage bucket</dt><dd className="font-mono text-slate-900 break-all">{status.storageBucket}</dd></div>
          </dl>
          <ul className="divide-y divide-slate-100">
            {SERVICES.map(([key, label, detail]) => <ServiceRow key={key} label={label} detail={detail} check={status.services[key]} />)}
          </ul>
          <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3 mt-6">
            <i className="fa-solid fa-lock mr-1.5 text-slate-400" aria-hidden="true"></i>
            The Firebase service key is stored in the hosting settings (Vercel), never in this panel, so a compromised admin account can’t take over the Firebase project.
          </p>
        </Panel>

        <div className="space-y-8">
          <SettingsForm title="Sign-in methods" save={() => adminApi.saveSignIn(signIn)}>
            <p className="text-sm text-slate-500">What guests and hosts can use to log in. The control-center login always offers both, so the team can’t be locked out.</p>
            <Toggle label="Google" detail="One-click sign-in with a Google account" checked={signIn.google} onChange={(google) => setSignIn({ ...signIn, google })} />
            <Toggle label="Phone number (OTP)" detail="A 6-digit code by SMS. Firebase charges per SMS beyond its free tier." checked={signIn.phone} onChange={(phone) => setSignIn({ ...signIn, phone })} />
            <p className="text-xs text-slate-500">A method must also be enabled in the Firebase console (Authentication → Sign-in method) to work.</p>
          </SettingsForm>

          <SettingsForm title="Analytics &amp; tracking" save={() => adminApi.saveAnalytics(analytics)}>
            <p className="text-sm text-slate-500">
              Our own counting is built in and needs nothing attached: it keeps no address, no name and no trail, only how
              many. Google and Meta are optional, and go alongside it rather than instead of it.
            </p>
            <Toggle
              label="Count visits ourselves"
              detail="Off stops every beacon being accepted. The Analytics screens keep working from bookings and payments."
              checked={analytics.enabled}
              onChange={(enabled) => setAnalytics({ ...analytics, enabled })}
            />
            <Toggle
              label="Count clients' own websites too"
              detail="Gives each client visitor figures of their own in their portal."
              checked={analytics.trackClientSites}
              onChange={(trackClientSites) => setAnalytics({ ...analytics, trackClientSites })}
            />

            <TagField
              id="ga4" label="Google Analytics 4" placeholder="G-XXXXXXXXXX"
              detail="The measurement id from Google Analytics → Admin → Data streams."
              value={analytics.ga4} onChange={(ga4) => setAnalytics({ ...analytics, ga4 })}
            />
            <TagField
              id="meta-pixel" label="Meta pixel" placeholder="123456789012345"
              detail="The pixel id from Meta Events Manager. Digits only."
              value={analytics.metaPixel} onChange={(metaPixel) => setAnalytics({ ...analytics, metaPixel })}
            />
            <TagField
              id="gtm" label="Google Tag Manager" placeholder="GTM-XXXXXXX"
              detail="Optional. Run any other tag from one container without another release."
              value={analytics.gtm} onChange={(gtm) => setAnalytics({ ...analytics, gtm })}
            />
            <TagField
              id="search-console" label="Search Console verification" placeholder="Verification token"
              detail="The token Google asks you to put in a meta tag, so you can see what people searched for."
              value={analytics.searchConsole} onChange={(searchConsole) => setAnalytics({ ...analytics, searchConsole })}
            />

            <div>
              <label htmlFor="retention" className="block text-sm text-slate-600">Keep daily counts for</label>
              <select id="retention" value={analytics.retentionDays} onChange={(e) => setAnalytics({ ...analytics, retentionDays: Number(e.target.value) })}
                className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-semibold mt-1">
                {[90, 180, 400, 730, 1095].map((n) => <option key={n} value={n}>{n} days</option>)}
              </select>
              <p className="text-xs text-slate-500 mt-1">Older days are dropped by the nightly job. A year and a bit lets you compare this month with the same month last year.</p>
            </div>

            <p className="text-xs text-slate-500 pt-2">
              A tag loads only once its id is saved here, and nothing is sent to Google or Meta before that.
              See it all on <Link to="/analytics" className="font-semibold text-brand-700">Analytics</Link>.
            </p>
          </SettingsForm>

          <SettingsForm title="Photo uploads" save={() => adminApi.saveUploads(uploads)}>
            <label htmlFor="max-mb" className="block text-sm text-slate-600">Largest photo a host may choose</label>
            <select id="max-mb" value={uploads.maxMb} onChange={(e) => setUploads({ ...uploads, maxMb: Number(e.target.value) })}
              className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-semibold">
              {[2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n} MB</option>)}
            </select>
            <p className="text-xs text-slate-500">This is the file a host picks. Photos are cropped and shrunk in their browser before they are sent, so what reaches storage is a few hundred kilobytes whatever they choose.</p>
            <p className="text-xs text-slate-500 pt-2">Video tours aren’t uploaded here: a listing links to a video on the BookYourGetaway YouTube channel, which keeps pages fast and storage costs low.</p>
          </SettingsForm>
        </div>
      </div>
    </>
  )
}

function ServiceRow({ label, detail, check }: { label: string; detail: string; check: ServiceCheck }) {
  return (
    <li className="py-3 flex items-start justify-between gap-4">
      <div>
        <p className="font-bold text-sm text-slate-900">{label}</p>
        <p className="text-xs text-slate-500">{detail}</p>
        {!check.ok && <p className="text-xs text-rose-600 mt-1">{check.message}</p>}
      </div>
      <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${check.ok ? 'bg-brand-100 text-brand-700' : 'bg-rose-100 text-rose-700'}`}>
        <i className={`fa-solid ${check.ok ? 'fa-circle-check' : 'fa-circle-exclamation'} mr-1`} aria-hidden="true"></i>{check.ok ? 'Connected' : 'Problem'}
      </span>
    </li>
  )
}

function Toggle({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 p-3 rounded-2xl border border-slate-200 cursor-pointer">
      <span>
        <span className="block font-bold text-sm text-slate-900">{label}</span>
        <span className="block text-xs text-slate-500">{detail}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      <span className={`relative w-11 h-6 rounded-full transition shrink-0 ${checked ? 'bg-brand-600' : 'bg-slate-300'}`} aria-hidden="true">
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </label>
  )
}

/** One id to paste in. Blank is always allowed: a blank id simply leaves that service out. */
function TagField({ id, label, detail, placeholder, value, onChange }: {
  id: string; label: string; detail: string; placeholder: string; value: string; onChange: (v: string) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800">{label}</label>
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-mono focus:outline-none focus:border-brand-500"
      />
      <p className="text-xs text-slate-500 mt-1">{detail}</p>
    </div>
  )
}


/**
 * Whether the website is open to the public, and when it opens if it is not.
 *
 * Put first on this page because it outranks everything under it: with the countdown up, none of
 * the rest is being seen by anybody. The date does the opening on its own, so nobody has to be
 * awake at midnight — the switch only says whether the date still applies.
 */
function LaunchPanel({ launch, setLaunch, demo, onDemoCleared }: {
  launch: LaunchSettings
  setLaunch: (l: LaunchSettings) => void
  demo: DemoInventory | null
  onDemoCleared: (found: DemoInventory) => void
}) {
  const held = beforeLaunch(launch)
  const seeded = hasDemoData(demo)
  const when = launchWhen(launch)
  const days = Math.ceil((Date.parse(`${launch.date}T${launch.time || '00:00'}:00+05:30`) - Date.now()) / 86_400_000)
  const set = (patch: Partial<LaunchSettings>) => setLaunch({ ...launch, ...patch })
  const field = 'w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm focus:outline-none focus:border-brand-500'

  return (
    <SettingsForm title="Launch countdown" save={() => adminApi.saveLaunch(launch)}>
      <div className={`rounded-2xl border p-4 ${held ? 'bg-amber-50 border-amber-200' : 'bg-brand-50 border-brand-200'}`}>
        <p className="text-sm font-bold text-slate-900">
          <i className={`fa-solid ${held ? 'fa-hourglass-half text-amber-600' : 'fa-circle-check text-brand-600'} mr-2`} aria-hidden="true"></i>
          {held ? 'The website is closed to the public' : 'The website is open to the public'}
        </p>
        <p className="text-xs text-slate-600 mt-1.5">
          {held
            ? <>Visitors see the countdown. It opens by itself {when ? `on ${when} IST` : 'on the date below'}{days > 0 ? `, in ${days} ${days === 1 ? 'day' : 'days'}` : ''} — you do not have to be here. You are let through because you are signed in as an admin; to show someone else, send them any page with <code className="bg-white px-1 rounded">?preview=1</code> on the end.</>
            : launch.enabled
              ? 'The opening moment has passed, so the countdown has lifted itself. Move the date forward to put it back up.'
              : 'The countdown is switched off. Turn it on to put the holding page back in front of the marketplace.'}
        </p>
      </div>

      <Toggle
        label="Hold the website behind a countdown" checked={launch.enabled}
        detail="Off opens the marketplace to everyone straight away, whatever the date below says."
        onChange={(enabled) => set({ enabled })}
      />

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="launch-date" className="block text-xs font-bold uppercase text-slate-500">Opening day</label>
          <input id="launch-date" type="date" value={launch.date} onChange={(e) => set({ date: e.target.value })} className={`${field} mt-1`} />
        </div>
        <div>
          <label htmlFor="launch-time" className="block text-xs font-bold uppercase text-slate-500">Opening time (IST)</label>
          <input id="launch-time" type="time" value={launch.time} onChange={(e) => set({ time: e.target.value })} className={`${field} mt-1`} />
        </div>
      </div>

      {held && <PreviewLink />}

      {demo && <DemoData found={demo} onCleared={onDemoCleared} />}

      {held && (
        <button
          type="button"
          disabled={seeded}
          onClick={() => set({ enabled: false })}
          className="w-full sm:w-auto bg-brand-600 hover:bg-brand-500 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold py-2.5 px-6 rounded-2xl text-sm"
        >
          <i className="fa-solid fa-bolt mr-2" aria-hidden="true"></i> Open the website now
        </button>
      )}
      {held && (
        <p className="text-xs text-slate-400 -mt-2">
          {seeded
            ? 'Remove the demo data above before the website can be opened. The server refuses the save as well, so this cannot be got round by editing the date.'
            : 'Switches the countdown off. Nothing is saved until you press Save below.'}
        </p>
      )}

      <hr className="border-slate-100" />

      <Toggle label="Show the clock" checked={launch.showCountdown} detail="Off leaves the words without a countdown, for when the date is not settled." onChange={(showCountdown) => set({ showCountdown })} />
      <Toggle label="Offer to write when we open" checked={launch.collectEmails} detail="Names and emails arrive in Messages, under “Tell me when you open”." onChange={(collectEmails) => set({ collectEmails })} />

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="launch-eyebrow" className="block text-xs font-bold uppercase text-slate-500">Small line above</label>
          <input id="launch-eyebrow" value={launch.eyebrow} onChange={(e) => set({ eyebrow: e.target.value })} className={`${field} mt-1`} maxLength={60} />
        </div>
        <div>
          <label htmlFor="launch-image" className="block text-xs font-bold uppercase text-slate-500">Background photograph</label>
          <input id="launch-image" value={launch.image} onChange={(e) => set({ image: e.target.value })} placeholder="Leave blank for the built-in one" className={`${field} mt-1`} />
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="launch-title" className="block text-xs font-bold uppercase text-slate-500">Headline</label>
          <input id="launch-title" value={launch.title} onChange={(e) => set({ title: e.target.value })} className={`${field} mt-1`} maxLength={120} />
        </div>
        <div>
          <label htmlFor="launch-highlight" className="block text-xs font-bold uppercase text-slate-500">Headline tail, in brand colours</label>
          <input id="launch-highlight" value={launch.highlight} onChange={(e) => set({ highlight: e.target.value })} className={`${field} mt-1`} maxLength={80} />
        </div>
      </div>
      <div>
        <label htmlFor="launch-message" className="block text-xs font-bold uppercase text-slate-500">What it says</label>
        <textarea id="launch-message" rows={3} value={launch.message} onChange={(e) => set({ message: e.target.value })} className={`${field} mt-1`} maxLength={400} />
      </div>
    </SettingsForm>
  )
}

/**
 * The link to hand to anyone who should see the website before it opens — a listing owner wanting
 * to check their page, somebody being shown round. It is a key rather than a secret: whoever holds
 * it is through, and stays through on that browser until ?preview=0 sends them back.
 */
function PreviewLink() {
  const [copied, setCopied] = useState(false)
  // The website is at the root of this same domain unless it has been moved to one of its own.
  const origin = /^https?:\/\//.test(appUrls.website) ? appUrls.website : window.location.origin
  const link = previewLink(origin)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      // Some browsers refuse the clipboard outright; the field beside it is selectable either way.
      setCopied(false)
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-xs font-bold uppercase text-slate-500">Preview link</p>
      <p className="text-xs text-slate-500 mt-1">Opens the whole website, demo stays and all, for anyone you send it to. They stay let in until they visit the same address with <code className="bg-white px-1 rounded">?preview=0</code>.</p>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <input
          readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Preview link"
          className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl p-2.5 text-sm font-mono text-slate-700"
        />
        <button type="button" onClick={copy} className="bg-slate-800 hover:bg-slate-700 text-white font-bold py-2.5 px-4 rounded-xl text-sm">
          {copied && <i className="fa-solid fa-check mr-2" aria-hidden="true"></i>}{copied ? 'Copied' : 'Copy'}
        </button>
        <a href={link} target="_blank" rel="noreferrer" className="font-bold text-sm text-brand-700 hover:text-brand-600 px-2">
          Open <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true"></i>
        </a>
      </div>
      {copied && <p role="status" className="sr-only">Preview link copied.</p>}
    </div>
  )
}

/**
 * What the seed left on this site, and the one button that takes it off. A preview is meant to be
 * full of it; the website the public walks into must have none, or a visitor can try to book a
 * farmstay that was never built.
 */
function DemoData({ found, onCleared }: { found: DemoInventory; onCleared: (found: DemoInventory) => void }) {
  const [confirming, setConfirming] = useState(false)
  const [state, setState] = useState<'idle' | 'working' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [went, setWent] = useState<DemoInventory | null>(null)

  if (!hasDemoData(found) && state !== 'done') {
    return (
      <p className="text-xs font-semibold text-brand-700">
        <i className="fa-solid fa-circle-check mr-1.5" aria-hidden="true"></i>
        No demo data on this site.
      </p>
    )
  }

  const clear = async () => {
    setState('working')
    setError(null)
    try {
      const { removed } = await adminApi.clearDemoData()
      setWent(removed)
      setState('done')
      setConfirming(false)
      onCleared({ accounts: 0, listings: 0, bookings: 0, reviews: 0, coupons: 0, promotions: 0 })
    } catch (e) {
      setError((e as Error).message)
      setState('idle')
    }
  }

  if (state === 'done') {
    return (
      <p role="status" className="text-sm font-semibold text-brand-700">
        <i className="fa-solid fa-check mr-1.5" aria-hidden="true"></i>
        Demo data removed{went ? ` — ${demoSummary(went)} gone` : ''}. The demo sign-ins no longer work.
      </p>
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
      <div>
        <p className="text-sm font-bold text-slate-900">
          <i className="fa-solid fa-circle-info text-slate-500 mr-2" aria-hidden="true"></i>
          Demo data is on this site, and hidden from visitors
        </p>
        <p className="text-xs text-slate-600 mt-1.5">
          {demoSummary(found)} from the sample content. A visitor never meets any of it: the seed’s stays are kept out of search, the destination lists, the homepage, every stay page and the sitemap. Signed in with a demo account — or looking from here — you see the lot, which is what makes a demo sign-in worth having.
        </p>
        <p className="text-xs text-slate-500 mt-1.5">
          So there is nothing you need to do before opening day. Remove it only when you want the demo gone for good; it takes the demo sign-ins with it, and cannot be undone. Only records belonging to a demo account go — real listings and accounts, the website’s own content, pages, settings and enquiries are all kept.
        </p>
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-rose-700">Permanently delete the demo data?</span>
          <button type="button" disabled={state === 'working'} onClick={clear} className="bg-rose-600 disabled:bg-slate-400 text-white font-bold py-2 px-4 rounded-xl text-sm">
            {state === 'working' ? 'Removing…' : 'Yes, remove it'}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="text-sm font-bold text-slate-600">Cancel</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold py-2.5 px-6 rounded-2xl text-sm">
          <i className="fa-solid fa-ban mr-2" aria-hidden="true"></i> Remove the demo data
        </button>
      )}
      {error && <p role="alert" className="text-xs text-rose-600 font-semibold">{error}</p>}
    </div>
  )
}

function SettingsForm({ title, save, children }: { title: string; save: () => Promise<void>; children: React.ReactNode }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)
  return (
    <Panel title={title}>
      <form
        className="space-y-4"
        onChange={() => state === 'saved' && setState('idle')}
        onSubmit={async (e) => {
          e.preventDefault()
          setState('saving')
          setError(null)
          try {
            await save()
            setState('saved')
          } catch (err) {
            const fields = (err as ApiError).fields ?? {}
            setError(Object.keys(fields).length ? Object.values(fields).join(' ') : (err as Error).message)
            setState('idle')
          }
        }}
      >
        {children}
        {error && <p role="alert" className="text-xs text-rose-600 font-semibold">{error}</p>}
        <div className="flex items-center gap-4">
          <button type="submit" disabled={state === 'saving'} className="bg-slate-900 disabled:bg-slate-400 text-white font-bold py-2.5 px-6 rounded-2xl text-sm">{state === 'saving' ? 'Saving…' : 'Save'}</button>
          {state === 'saved' && <p role="status" className="text-sm font-semibold text-brand-700"><i className="fa-solid fa-check mr-1" aria-hidden="true"></i>Saved</p>}
        </div>
      </form>
    </Panel>
  )
}

function PercentField({ id, label, detail, value, onChange }: { id: string; label: string; detail: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold uppercase text-slate-500">{label}</label>
      <div className="flex items-center mt-1">
        <input id={id} type="number" min={0} max={60} step="any" value={value} onChange={(e) => onChange(Number(e.target.value))}
          className="w-24 bg-slate-50 border border-slate-200 rounded-l-xl p-2.5 text-sm font-semibold focus:outline-none focus:border-brand-500" />
        <span className="px-3 py-2.5 bg-slate-100 border border-l-0 border-slate-200 rounded-r-xl text-sm text-slate-600">%</span>
      </div>
      <p className="text-xs text-slate-400 mt-1">{detail}</p>
    </div>
  )
}

/** Razorpay keys. The key secret and webhook secret are write-only: the panel only shows whether they're set. */
function PaymentsPanel() {
  const [view, setView] = useState<PaymentSettingsView | null>(null)
  const [form, setForm] = useState({ enabled: false, keyId: '', keySecret: '', webhookSecret: '', payoutAccountNumber: '' })
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'save' | 'test' | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const apply = (v: PaymentSettingsView) => {
    setView(v)
    setForm({ enabled: v.enabled, keyId: v.keyId, keySecret: '', webhookSecret: '', payoutAccountNumber: v.payoutAccountNumber })
  }
  useEffect(() => {
    adminApi.payments().then(apply).catch((e) => setError(e.message))
  }, [])

  if (!view) return <Panel title="Payments (Razorpay)">{error ? <ErrorNote message={error} /> : <Spinner />}</Panel>

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy('save')
    setError(null)
    setFields({})
    setMessage(null)
    try {
      apply(await adminApi.savePayments({ enabled: form.enabled, keyId: form.keyId.trim(), keySecret: form.keySecret.trim() || undefined, webhookSecret: form.webhookSecret.trim() || undefined, payoutAccountNumber: form.payoutAccountNumber.trim() }))
      setMessage('Saved.')
    } catch (err) {
      setFields((err as ApiError).fields ?? {})
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const test = async () => {
    setBusy('test')
    setError(null)
    setMessage(null)
    try {
      const r = await adminApi.testPayments()
      setMessage(`Connected to Razorpay (${r.mode} mode).`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const input = 'w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-mono focus:outline-none focus:border-brand-500'
  const modeBadge = view.mode === 'live' ? 'bg-brand-100 text-brand-700' : view.mode === 'test' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'

  return (
    <Panel title="Payments (Razorpay)" action={<span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${modeBadge}`}>{view.mode === 'unset' ? 'No keys' : `${view.mode} keys`}</span>}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <p className="text-sm text-slate-500">
          Guests pay by UPI, card or net banking through Razorpay. Until online payments are switched on, bookings run in <span className="font-semibold">test mode</span> and no money is taken.
          Find your keys in the Razorpay Dashboard → Account &amp; Settings → API Keys.
        </p>
        {!view.encryptionReady && (
          <p className="text-xs text-rose-700 bg-rose-50 rounded-xl p-3">
            Add a <span className="font-mono">SETTINGS_ENCRYPTION_KEY</span> environment variable in Vercel (any long random text) and redeploy before saving keys. It encrypts the secrets stored in the database.
          </p>
        )}
        <Toggle label="Take payments online" detail="When off, bookings are confirmed in test mode without payment." checked={form.enabled} onChange={(enabled) => setForm({ ...form, enabled })} />
        <div>
          <label htmlFor="rzp-key" className="block text-xs font-bold uppercase text-slate-500 mb-1">Key ID</label>
          <input id="rzp-key" autoComplete="off" spellCheck={false} value={form.keyId} onChange={(e) => setForm({ ...form, keyId: e.target.value })} placeholder="rzp_live_…" className={input} />
          {fields.keyId && <p className="text-xs text-rose-600 font-semibold mt-1">{fields.keyId}</p>}
        </div>
        <div>
          <label htmlFor="rzp-secret" className="block text-xs font-bold uppercase text-slate-500 mb-1">Key secret</label>
          <input id="rzp-secret" type="password" autoComplete="new-password" value={form.keySecret} onChange={(e) => setForm({ ...form, keySecret: e.target.value })}
            placeholder={view.keySecretLast4 ? `Saved (ends in ${view.keySecretLast4}). Leave blank to keep it.` : 'Paste the key secret'} className={input} />
          {fields.keySecret && <p className="text-xs text-rose-600 font-semibold mt-1">{fields.keySecret}</p>}
        </div>
        <div>
          <label htmlFor="rzp-webhook" className="block text-xs font-bold uppercase text-slate-500 mb-1">Webhook secret</label>
          <input id="rzp-webhook" type="password" autoComplete="new-password" value={form.webhookSecret} onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })}
            placeholder={view.webhookSecretSet ? 'Saved. Leave blank to keep it.' : 'The secret you choose when adding the webhook'} className={input} />
          <p className="text-xs text-slate-500 mt-1">
            In Razorpay → Webhooks, add <span className="font-mono break-all select-all">{view.webhookUrl}</span> with the events <span className="font-mono">payment.authorized</span>, <span className="font-mono">payment.captured</span> and <span className="font-mono">payment.failed</span>.
            This confirms bookings even if a guest closes the page right after paying.
          </p>
        </div>
        <div>
          <label htmlFor="rzpx-account" className="block text-xs font-bold uppercase text-slate-500 mb-1">RazorpayX account number (for payouts)</label>
          <input id="rzpx-account" autoComplete="off" spellCheck={false} inputMode="numeric" value={form.payoutAccountNumber}
            onChange={(e) => setForm({ ...form, payoutAccountNumber: e.target.value })}
            placeholder="2323230000000000" className={input} />
          {fields.payoutAccountNumber && <p className="text-xs text-rose-600 font-semibold mt-1">{fields.payoutAccountNumber}</p>}
          <p className="text-xs text-slate-500 mt-1">
            {view.payoutsAutomatic
              ? 'Payouts can be sent from the Payouts screen. The money leaves this account by IMPS, NEFT or UPI, and the screen fills in the bank’s reference once it has one.'
              : 'Leave this empty and payouts stay as they are — worked out here, transferred by hand, and recorded on the Payouts screen. Fill it in to send them from the panel instead.'}
          </p>
        </div>
        <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
          <i className="fa-solid fa-lock mr-1.5 text-slate-400" aria-hidden="true"></i>
          Secrets are encrypted before they’re stored and are never shown again. Every change is recorded in the activity log.
        </p>
        {error && !Object.keys(fields).length && <p role="alert" className="text-xs text-rose-600 font-semibold">{error}</p>}
        {message && <p role="status" className="text-sm font-semibold text-brand-700"><i className="fa-solid fa-check mr-1" aria-hidden="true"></i>{message}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={!!busy} className="bg-slate-900 disabled:bg-slate-400 text-white font-bold py-2.5 px-6 rounded-2xl text-sm">{busy === 'save' ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={test} disabled={!!busy || !view.keySecretLast4} className="bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold py-2.5 px-6 rounded-2xl text-sm">
            {busy === 'test' ? 'Checking…' : 'Test connection'}
          </button>
        </div>
        {view.updatedAt && <p className="text-xs text-slate-400">Last changed {new Date(view.updatedAt).toLocaleString('en-IN')}</p>}
      </form>
    </Panel>
  )
}

/** Only shown while SEED_DEMO_DATA is on (client previews). */
function DemoPanel() {
  const [confirming, setConfirming] = useState(false)
  const [state, setState] = useState<'idle' | 'working' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const reset = async () => {
    setState('working')
    setError(null)
    try {
      await adminApi.resetDemo()
      setState('done')
      setConfirming(false)
    } catch (e) {
      setError((e as Error).message)
      setState('idle')
    }
  }
  return (
    <Panel title="Demo data">
      <div className="space-y-4">
        <p className="text-sm text-slate-500">
          Replaces every listing, booking, review, message and activity entry with fresh demo data (rupee prices, booking requests, managed and self-managed stays).
          Real accounts, website content, pages and payment keys are kept.
        </p>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-3 bg-rose-50 rounded-2xl p-3">
            <span className="text-sm font-semibold text-rose-700">This deletes all current listings and bookings. Continue?</span>
            <button type="button" disabled={state === 'working'} onClick={reset} className="bg-rose-600 disabled:bg-slate-400 text-white font-bold py-2 px-4 rounded-xl text-sm">{state === 'working' ? 'Resetting…' : 'Yes, reset'}</button>
            <button type="button" onClick={() => setConfirming(false)} className="text-sm font-bold text-slate-600">Cancel</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2.5 px-6 rounded-2xl text-sm">Reset demo data</button>
        )}
        {state === 'done' && <p role="status" className="text-sm font-semibold text-brand-700"><i className="fa-solid fa-check mr-1" aria-hidden="true"></i>Demo data reset. Reload any open pages.</p>}
        {error && <p role="alert" className="text-xs text-rose-600 font-semibold">{error}</p>}
      </div>
    </Panel>
  )
}


/**
 * Guide prices in a visitor's own currency. Nothing here changes what anyone is charged: every
 * booking, invoice and payout is in rupees. This only decides what a guest reads while choosing.
 */
function CurrencyPanel() {
  const [settings, setSettings] = useState<CurrencySettings | null>(null)
  const [busy, setBusy] = useState<'refresh' | 'fallback' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    adminApi.currency().then((r) => setSettings(r.currency)).catch((e) => setError(e.message))
  }, [])

  if (!settings) return <Panel title="Currency">{error ? <ErrorNote message={error} /> : <Spinner />}</Panel>

  const toggle = (code: string) => setSettings({
    ...settings,
    offered: settings.offered.includes(code) ? settings.offered.filter((c) => c !== code) : [...settings.offered, code],
  })

  const run = async (what: 'refresh' | 'fallback') => {
    setBusy(what)
    setError(null)
    setMessage(null)
    try {
      if (what === 'refresh') {
        const r = await adminApi.refreshRates()
        setSettings(r.currency)
        setMessage(r.updated ? `Rates refreshed (${r.detail}).` : `Rates were left as they were — ${r.detail}.`)
      } else {
        setSettings((await adminApi.useFallbackRates()).currency)
        setMessage('Back on the built-in rates.')
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const age = ratesAge(settings)
  const others = CURRENCIES.filter((c) => c.code !== BASE_CURRENCY)

  return (
    <SettingsForm title="Currency" save={async () => setSettings((await adminApi.saveCurrency(settings)).currency)}>
      <p className="text-sm text-slate-500">
        A guest from outside India can read prices in their own currency. Every booking is still taken in rupees, and every
        invoice and payout is in rupees — this only changes the figure on the listing and in the quote, which is labelled
        as a guide wherever it appears.
      </p>

      <Toggle
        label="Offer other currencies" checked={settings.enabled}
        detail="Off means every price on the website reads in rupees, as it did before."
        onChange={(enabled) => setSettings({ ...settings, enabled })}
      />

      <div>
        <p className="block text-xs font-bold uppercase text-slate-500 mb-2">Offered in the picker</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {others.map((c) => (
            <label key={c.code} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm cursor-pointer">
              <input type="checkbox" checked={settings.offered.includes(c.code)} onChange={() => toggle(c.code)} className="accent-brand-600" />
              <span className="font-semibold text-slate-800">{c.code}</span>
              <span className="text-slate-400 text-xs truncate">{c.symbol.trim()}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-400 mt-1">Rupees are always offered, whatever is ticked here.</p>
      </div>

      <PercentField
        id="currency-margin" label="Margin on the rate" value={settings.marginPct}
        detail="Added to the market rate before a guide price is shown. A card charged abroad costs a little more than the market rate, so a guide without a margin always reads lower than the guest's statement. 2% is about right; the most allowed is 10%."
        onChange={(marginPct) => setSettings({ ...settings, marginPct })}
      />

      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
        <p className="text-xs font-bold uppercase text-slate-500">Exchange rates</p>
        <p className="text-sm text-slate-700 mt-1">
          {settings.ratesSource === 'live'
            ? `Fetched ${age ?? 'recently'} from the rate service.`
            : 'Using the built-in table, which ships with the release and goes stale.'}
          {' '}Refreshed once a day by the nightly job.
        </p>
        <p className="text-xs text-slate-500 mt-2 tabular-nums">
          {others.filter((c) => settings.rates[c.code]).map((c) => `1 ₹ = ${settings.rates[c.code]} ${c.code}`).slice(0, 4).join(' · ')}
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          <button type="button" onClick={() => run('refresh')} disabled={!!busy}
            className="bg-slate-900 disabled:bg-slate-400 text-white text-xs font-bold py-2 px-4 rounded-xl">
            {busy === 'refresh' ? 'Fetching…' : 'Refresh now'}
          </button>
          {settings.ratesSource === 'live' && (
            <button type="button" onClick={() => run('fallback')} disabled={!!busy}
              className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold py-2 px-4 rounded-xl">
              {busy === 'fallback' ? 'Resetting…' : 'Use built-in rates'}
            </button>
          )}
        </div>
        {message && <p role="status" className="text-xs font-semibold text-brand-700 mt-2">{message}</p>}
        {error && <p role="alert" className="text-xs font-semibold text-rose-600 mt-2">{error}</p>}
      </div>
    </SettingsForm>
  )
}
