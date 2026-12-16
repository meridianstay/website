import { beforeLaunch, GST_STATES, isGstin, realDate, isGa4Id, isGtmId, isMetaPixelId, stateName, isIconName, AD_PLACEMENTS, AD_REACH, PAYOUT_SCHEDULES, PLAN_LIMITS, ABOUT_LIMITS, aboutSchema, defaultClientPlans, withAboutDefaults, type AboutItem, type AboutPage, type ContentPage, type Me, type LaunchSettings, type PageSection, type SiteSettings } from '@meridian/shared'
import { auditLogRepo, contentRepo } from '../repositories'
import { AppError, notFound } from '../http/errors'
import { checkLength, collect, isImageUrl, str } from '../http/validate'
import { demoDataPresent } from '../store/demoData'

// Admin-editable settings (homepage, announcement, sign-in methods, uploads, commission) and information pages.

/** Addresses used by other parts of the site, which pages can't take. */
const RESERVED_SLUGS = ['about', 'search', 'stays', 'book', 'booking', 'login', 'signup', 'contact', 'sitemap', 'api', 'admin', 'host', 'account']

export const contentService = {
  /** Saves one settings document, keeping only known fields with the same types as the defaults. */
  async saveSetting(admin: Me, key: string, body: Record<string, unknown>) {
    const current = await contentRepo.settings()
    if (!(key in current)) throw new AppError(404, 'Unknown setting.')
    const template = current[key as keyof SiteSettings] as unknown as Record<string, unknown>
    const value: Record<string, unknown> = {}
    const fields: Record<string, string> = {}
    for (const [field, def] of Object.entries(template)) {
      // Lists (promotion plans) are checked by the rules below rather than field by field.
      if (Array.isArray(def)) value[field] = Array.isArray(body[field]) ? body[field] : def
      else if (typeof def === 'boolean') value[field] = body[field] === true
      else if (typeof def === 'number') {
        value[field] = Number(body[field])
        if (!Number.isFinite(value[field])) fields[field] = 'Enter a number.'
      } else {
        value[field] = str(body[field])
        if ((value[field] as string).length > 400) fields[field] = 'Keep this under 400 characters.'
      }
    }
    if (key === 'homepage') for (const f of ['heroTitle', 'heroHighlight', 'featuredTitle']) if (!value[f]) fields[f] = 'This can’t be empty.'
    if (key === 'announcement' && value.enabled && !value.text) fields.text = 'Write the announcement text.'
    if (key === 'deposits') {
      // A window under a day gives an owner no chance to look; one over a fortnight keeps a
      // guest's money for no good reason. The cap stops a listing asking for a fortune.
      const hours = Number(value.claimHours)
      if (hours < 12 || hours > 336) fields.claimHours = 'Give the owner between 12 hours and 14 days to claim.'
      const max = Number(value.maxAmount)
      if (max < 0 || max > 200_000) fields.maxAmount = 'Set the most a stay may hold between ₹0 and ₹2,00,000.'
    }
    if (key === 'launch' && value.enabled) {
      // A date nobody can parse is worse than no countdown: the page would hold the website shut
      // with a clock that never moves. Refuse it here rather than let the website work it out.
      if (!realDate(String(value.date))) fields.date = 'Give the opening day as a real date, YYYY-MM-DD.'
      if (!/^\d{2}:\d{2}$/.test(String(value.time))) fields.time = 'Give the opening time as HH:MM.'
      if (!fields.date && !fields.time && Number.isNaN(Date.parse(`${value.date}T${value.time}:00+05:30`))) {
        fields.time = 'That is not a real time of day.'
      }
      if (!value.title) fields.title = 'Write something for the page to say.'
    }
    if (key === 'launch' && !fields.date && !fields.time) {
      /*
       * The one save that can put invented stays in front of a real visitor: switching the
       * countdown off, or setting an opening moment that has already gone by. Either opens the
       * doors on the spot. If the seed's listings are still here, refuse — the control centre has a
       * button to clear them an inch away, and a refusal that names the fix costs a few seconds,
       * while a marketplace of fictional farmstays costs the visitor's trust for good.
       */
      const opensNow = !value.enabled || !beforeLaunch(value as unknown as LaunchSettings)
      if (opensNow && (await demoDataPresent())) {
        fields.enabled = 'Remove the demo data first — opening now would show visitors invented stays as real ones.'
      }
    }
    if (key === 'signIn' && !value.google && !value.phone) fields.google = 'Keep at least one sign-in method on, or guests and hosts can’t log in.'
    // The picked file's limit. The browser crops and shrinks it first, so what we receive is far smaller
    // than this and stays well under the 4.5 MB body limit our hosting allows.
    if (key === 'uploads' && !(Number(value.maxMb) >= 2 && Number(value.maxMb) <= 10)) fields.maxMb = 'Choose between 2 and 10 MB.'
    // An id in the wrong shape loads a tag that silently does nothing, which looks exactly like
    // working analytics until someone goes looking for the reports weeks later.
    if (key === 'analytics') {
      const ga4 = str(value.ga4).trim()
      const pixel = str(value.metaPixel).trim()
      const gtm = str(value.gtm).trim()
      if (ga4 && !isGa4Id(ga4)) fields.ga4 = 'A GA4 measurement id looks like G-XXXXXXXXXX.'
      if (pixel && !isMetaPixelId(pixel)) fields.metaPixel = 'A Meta pixel id is 8–20 digits, nothing else.'
      if (gtm && !isGtmId(gtm)) fields.gtm = 'A Tag Manager container looks like GTM-XXXXXXX.'
      if (!(Number(value.retentionDays) >= 30 && Number(value.retentionDays) <= 1095)) {
        fields.retentionDays = 'Keep between 30 and 1095 days.'
      }
      value.ga4 = ga4
      value.metaPixel = pixel
      value.gtm = gtm
      value.searchConsole = str(value.searchConsole).trim()
    }
    if (key === 'promotions') {
      const plans = Array.isArray(value.plans) ? (value.plans as Record<string, unknown>[]) : []
      if (!plans.length) fields.plans = 'Write at least one plan, or switch promotions off.'
      if (plans.length > PLAN_LIMITS.plans) fields.plans = `Keep it to ${PLAN_LIMITS.plans} plans.`
      const seen = new Set<string>()
      plans.forEach((plan, i) => {
        const id = str(plan.id)
        if (!id) fields[`plans.${i}.id`] = 'Every plan needs an id.'
        if (seen.has(id)) fields[`plans.${i}.id`] = 'Two plans share this id.'
        seen.add(id)
        if (!str(plan.name)) fields[`plans.${i}.name`] = 'Give the plan a name hosts will understand.'
        if (!AD_PLACEMENTS.some((p) => p.value === plan.placement)) fields[`plans.${i}.placement`] = 'Choose where it appears.'
        if (!AD_REACH.some((r) => r.value === plan.reach)) fields[`plans.${i}.reach`] = 'Choose how far it reaches.'
        if (!(Number(plan.slots) >= 1 && Number(plan.slots) <= PLAN_LIMITS.slots)) fields[`plans.${i}.slots`] = `Between 1 and ${PLAN_LIMITS.slots} slots.`
        if (!(Number(plan.pricePerDay) >= 0 && Number(plan.pricePerDay) <= PLAN_LIMITS.pricePerDay)) fields[`plans.${i}.pricePerDay`] = 'Enter a daily price in rupees (0–1,00,000).'
        if (!(Number(plan.maxDays) >= 1 && Number(plan.maxDays) <= PLAN_LIMITS.maxDays)) fields[`plans.${i}.maxDays`] = 'Between 1 and 365 days.'
      })
    }
    if (key === 'subscriptions') {
      const plans = Array.isArray(value.plans) ? (value.plans as Record<string, unknown>[]) : []
      // The three ids are what the platform decides entitlements from, so they are fixed; the
      // names, prices and wording are yours.
      const wanted = defaultClientPlans.map((p) => p.id)
      if (plans.length !== wanted.length || !wanted.every((id) => plans.some((p) => str(p.id) === id))) {
        fields.plans = 'Keep all four plans, Free included. Their prices and wording are yours to change; which plan is which is not.'
      }
      plans.forEach((plan, i) => {
        if (!str(plan.name)) fields[`plans.${i}.name`] = 'Give the plan a name clients will understand.'
        const price = Number(plan.pricePerYear)
        if (!(price >= 0 && price <= 500000)) fields[`plans.${i}.pricePerYear`] = 'Enter a yearly price in rupees (0–5,00,000).'
        if (!Array.isArray(plan.perks) || !plan.perks.length) fields[`plans.${i}.perks`] = 'List at least one thing the plan includes.'
      })
    }
    if (key === 'gst') {
      const on = value.enabled === true
      const gstin = String(value.gstin ?? '').trim().toUpperCase()
      value.gstin = gstin
      // Only checked when it is switched on: half-filled details are fine while it is off.
      if (on && !isGstin(gstin)) fields.gstin = 'That is not a GSTIN. It is 15 characters, e.g. 29ABCDE1234F1Z5.'
      if (on && !str(value.legalName)) fields.legalName = 'The name the business is registered under.'
      if (on && !GST_STATES.some((st) => st.code === value.stateCode)) fields.stateCode = 'Choose the state you are registered in.'
      // The GSTIN carries its own state in the first two digits; a mismatch means one of them is wrong.
      if (on && isGstin(gstin) && value.stateCode && gstin.slice(0, 2) !== value.stateCode) {
        fields.stateCode = `Your GSTIN begins ${gstin.slice(0, 2)}, which is ${stateName(gstin.slice(0, 2)) || 'another state'}.`
      }
      const slabs = Array.isArray(value.slabs) ? (value.slabs as Record<string, unknown>[]) : []
      if (on && !slabs.length) fields.slabs = 'Set at least one rate.'
      slabs.forEach((slab, i) => {
        const rate = Number(slab.rate)
        if (!(rate >= 0 && rate <= 50)) fields[`slabs.${i}.rate`] = 'A rate between 0 and 50%.'
        if (!(Number(slab.upTo) > 0)) fields[`slabs.${i}.upTo`] = 'Up to how much a night?'
      })
    }
    if (key === 'payouts') {
      if (!(Number(value.holdDays) >= 0 && Number(value.holdDays) <= 30)) fields.holdDays = 'Choose between 0 and 30 days.'
      if (!(Number(value.minimumPayout) >= 0 && Number(value.minimumPayout) <= 100000)) fields.minimumPayout = 'Enter an amount in rupees (0–1,00,000).'
      if (!PAYOUT_SCHEDULES.some((s) => s.value === value.schedule)) fields.schedule = 'Choose how often you pay hosts.'
    }
    if (key === 'commission') {
      for (const f of ['managedPct', 'selfPct']) if (!(Number(value[f]) >= 0 && Number(value[f]) <= 60)) fields[f] = 'Choose between 0 and 60%.'
      if (!(Number(value.cancellationFeePct) >= 0 && Number(value.cancellationFeePct) <= 50)) fields.cancellationFeePct = 'Choose between 0 and 50%.'
    }
    collect(fields)
    await contentRepo.saveSetting(key, value, admin.id)
    await auditLogRepo.record(admin, 'settings.update', 'settings', key, value)
    return value
  },

  /** Saves the About us page. Only the fields each section uses are kept; text lengths and links are checked. */
  async saveAbout(admin: Me, body: Record<string, unknown>) {
    const raw = withAboutDefaults(body as Partial<AboutPage>)
    const fields: Record<string, string> = {}
    const clean = (v: unknown, max: number, where: string) => {
      const t = str(v)
      if (t.length > max) fields[where] = `Keep this under ${max} characters.`
      return t
    }
    const link = (v: unknown, where: string) => {
      const t = str(v)
      if (t && !isImageUrl(t)) fields[where] = 'Upload a photo, or use an image link starting with https://'
      return t
    }
    const page: AboutPage = {
      hero: {
        eyebrow: clean(raw.hero.eyebrow, 60, 'hero.eyebrow'), title: clean(raw.hero.title, ABOUT_LIMITS.title, 'hero.title'),
        highlight: clean(raw.hero.highlight, 40, 'hero.highlight'), tagline: clean(raw.hero.tagline, ABOUT_LIMITS.tagline, 'hero.tagline'),
        image: link(raw.hero.image, 'hero.image'),
      },
      sections: {} as AboutPage['sections'],
    }
    if (!page.hero.title) fields['hero.title'] = 'The page needs a headline.'
    for (const def of aboutSchema) {
      const s = raw.sections[def.key]
      const at = (f: string) => `${def.key}.${f}`
      const items: AboutItem[] = (def.fields ? s.items.slice(0, def.maxItems ?? 8) : []).map((it, i) => {
        const use = (f: keyof AboutItem) => f in (def.fields ?? {})
        return {
          // The site ships a cut-down icon font, so only icons we actually have can be chosen.
          icon: use('icon') ? (!str(it.icon) || isIconName(str(it.icon)) ? str(it.icon) : ((fields[at(`items.${i}.icon`)] = 'Choose one of the icons in the list, e.g. leaf.'), '')) : '',
          title: use('title') ? clean(it.title, ABOUT_LIMITS.itemTitle, at(`items.${i}.title`)) : '',
          meta: use('meta') ? clean(it.meta, ABOUT_LIMITS.itemMeta, at(`items.${i}.meta`)) : '',
          text: use('text') ? clean(it.text, ABOUT_LIMITS.itemText, at(`items.${i}.text`)) : '',
          image: use('image') ? link(it.image, at(`items.${i}.image`)) : '',
        }
      }).filter((it) => it.title || it.text || it.image)
      page.sections[def.key] = {
        title: clean(s.title, ABOUT_LIMITS.title, at('title')), tagline: clean(s.tagline, ABOUT_LIMITS.tagline, at('tagline')),
        body: clean(s.body, ABOUT_LIMITS.body, at('body')), items,
      }
      if (!page.sections[def.key].title) fields[at('title')] = `${def.label} needs a title.`
    }
    collect(fields)
    await contentRepo.saveAbout(page, admin.id)
    await auditLogRepo.record(admin, 'page.save', 'page', 'about', { title: 'About us' })
    return page
  },

  async savePage(admin: Me, slug: string, body: Record<string, unknown>) {
    const title = str(body.title)
    const intro = str(body.intro)
    const sections: PageSection[] = Array.isArray(body.sections)
      ? body.sections
          .map((s: { heading?: unknown; body?: unknown }) => ({ heading: str(s.heading), body: Array.isArray(s.body) ? s.body.map(str).filter(Boolean) : [] }))
          .filter((s: PageSection) => s.heading || s.body.length)
      : []
    collect({
      slug: !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60 ? 'Use lowercase letters, numbers and dashes for the address.'
        : RESERVED_SLUGS.includes(slug) ? 'That address is used by another part of the site.' : null,
      title: checkLength(title, 'Title', 2, 120),
      intro: intro.length > 600 ? 'Keep the introduction under 600 characters.' : null,
    })
    const page: ContentPage = { slug, title, intro, sections, draft: body.draft === true, published: body.published !== false }
    await contentRepo.savePage(page, admin.id)
    await auditLogRepo.record(admin, 'page.save', 'page', slug, { title })
  },

  async deletePage(admin: Me, slug: string) {
    if (!(await contentRepo.deletePage(slug))) throw notFound('page')
    await auditLogRepo.record(admin, 'page.delete', 'page', slug)
  },
}
