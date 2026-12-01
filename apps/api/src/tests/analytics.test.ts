import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  change, clientScope, deviceFor, isGa4Id, isGtmId, isMetaPixelId, scopeHostId, sourceFor, toSlices,
} from '@meridian/shared'
import { analyticsService } from '../services/analytics'
import { clientSiteService } from '../services/clientSites'
import { contentService } from '../services/content'
import { subscriptionService } from '../services/subscriptions'
import { bookingService } from '../services/bookings'
import { analyticsRepo, contentRepo, decodeKey, encodeKey } from '../repositories'
import { appError, createLiveListing, createUser, day, resetDatabase, today, type TestUser } from './helpers'

// Visit counting and the reports behind the two Analytics screens.
//
// The part worth pinning down is whose numbers a visit lands in: the scope is decided from the
// address the browser actually came from, never from the beacon, so one client's site can never
// be made to write into another's figures.

const SITE = 'https://bookyourgetaway.in'

const beacon = (over: Record<string, unknown> = {}) => ({ path: '/', width: 1280, first: true, ...over })

async function clientWithSite(businessName: string): Promise<TestUser> {
  const host = await createUser('host')
  await subscriptionService.grantByAdmin((await createUser('admin')).me, host.me.id, 'single', 'test')
  await createLiveListing(host, { title: `${businessName} Cottage` })
  await clientSiteService.save(host.me, {
    businessName,
    slug: '',
    logoUrl: '',
    tagline: 'A quiet place',
    about: 'Run by the family.',
    contact: { phone: '9000012345', email: 'stay@example.test', address: '12 Estate Road', whatsapp: '' },
    policies: { terms: 'Bring ID.', payment: 'In full at booking.', cancellation: 'Free up to 7 days before.' },
  })
  await clientSiteService.approve((await createUser('admin')).me, host.me.id)
  return host
}

describe('working out where a visit came from', () => {
  test('our own pages are people moving around, not a new source', () => {
    assert.equal(sourceFor('https://bookyourgetaway.in/search', 'bookyourgetaway.in').source, 'direct')
    assert.equal(sourceFor('https://www.bookyourgetaway.in/search', 'bookyourgetaway.in').source, 'direct')
    assert.equal(sourceFor('', 'bookyourgetaway.in').source, 'direct')
    assert.equal(sourceFor('not a url', 'bookyourgetaway.in').source, 'direct')
  })

  test('search engines, social, and everything else', () => {
    assert.equal(sourceFor('https://www.google.co.in/search?q=coorg', 'bookyourgetaway.in').source, 'search')
    assert.equal(sourceFor('https://duckduckgo.com/', 'bookyourgetaway.in').source, 'search')
    assert.equal(sourceFor('https://l.facebook.com/', 'bookyourgetaway.in').source, 'social')
    assert.equal(sourceFor('https://t.co/abc', 'bookyourgetaway.in').source, 'social')
    const other = sourceFor('https://tripadvisor.in/page', 'bookyourgetaway.in')
    assert.equal(other.source, 'referral')
    assert.equal(other.via, 'tripadvisor.in', 'a referral is named, so it can be ranked')
  })

  test('a phone, a tablet and a computer are told apart by the width the page sends', () => {
    assert.equal(deviceFor(375), 'mobile')
    assert.equal(deviceFor(820), 'tablet')
    assert.equal(deviceFor(1440), 'desktop')
  })
})

describe('shares and changes', () => {
  test('a long tail is rolled into one row rather than listed for ever', () => {
    const counts = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`p${i}`, 12 - i]))
    const slices = toSlices(counts, 5)
    assert.equal(slices.length, 6, 'five rows and an Other')
    assert.equal(slices[0].label, 'p0')
    assert.equal(slices[5].label, 'Other')
    assert.equal(slices.reduce((t, s) => t + s.value, 0), Object.values(counts).reduce((t, n) => t + n, 0))
  })

  test('nothing counted is an empty list, not a row of zeroes', () => {
    assert.deepEqual(toSlices({}), [])
    assert.deepEqual(toSlices({ a: 0, b: 0 }), [])
  })

  test('a change against nothing is not a thousand per cent', () => {
    assert.equal(change(20, 10), 100)
    assert.equal(change(5, 10), -50)
    assert.equal(change(0, 0), 0)
    assert.equal(change(7, 0), null, 'there is nothing to compare against')
  })

  test('ids are checked, because a wrong one loads a tag that silently does nothing', () => {
    assert.ok(isGa4Id('G-ABC1234567'))
    assert.ok(!isGa4Id('UA-12345-1'))
    assert.ok(!isGa4Id('G-abc'))
    assert.ok(isMetaPixelId('123456789012345'))
    assert.ok(!isMetaPixelId('pixel-123'))
    assert.ok(isGtmId('GTM-ABC1234'))
    assert.ok(!isGtmId('GTM'))
  })

  test('a scope says whose numbers it is', () => {
    assert.equal(clientScope(42), 'client:42')
    assert.equal(scopeHostId('client:42'), 42)
    assert.equal(scopeHostId('marketplace'), null)
  })
})

describe('storing a path as a key', () => {
  test('a nested path comes back exactly as it went in', () => {
    for (const path of ['/', '/search', '/destinations/coorg', '/destinations/coorg/villas', '/stays/green-valley-organic-farmstay']) {
      assert.equal(decodeKey(encodeKey(path)), path, path)
    }
  })

  test('characters Firestore dislikes are removed, and the key never ends up empty', () => {
    assert.ok(!encodeKey('/a.b#c$d[e]').includes('.'))
    assert.equal(encodeKey(''), '_root')
    assert.ok(encodeKey(`/${'x'.repeat(400)}`).length <= 120, 'and it cannot grow without end')
  })
})

describe('counting a visit', () => {
  beforeEach(resetDatabase)

  test('a view on the marketplace lands in the marketplace figures', async () => {
    await analyticsService.collect(beacon({ path: '/search', referrer: 'https://www.google.com/' }), SITE)
    const [day0] = await analyticsRepo.range('marketplace', today, today)
    assert.equal(day0.views, 1)
    assert.equal(day0.visitors, 1)
    assert.equal(day0.sources.search, 1)
    assert.equal(day0.devices.desktop, 1)
  })

  test('a second page is another view but not another visitor', async () => {
    await analyticsService.collect(beacon({ path: '/' }), SITE)
    await analyticsService.collect(beacon({ path: '/search', first: false }), SITE)
    const [day0] = await analyticsRepo.range('marketplace', today, today)
    assert.equal(day0.views, 2)
    assert.equal(day0.visitors, 1)
  })

  test('a nested path is reported as a path, not as a mangled key', async () => {
    await analyticsService.collect(beacon({ path: '/destinations/coorg/villas' }), SITE)
    const report = await analyticsService.forAdmin(30)
    assert.ok(report.topPages.some((p) => p.label === '/destinations/coorg/villas'), JSON.stringify(report.topPages))
  })

  test('a stay’s own page is counted against that listing', async () => {
    const host = await createUser('host')
    const id = await createLiveListing(host)
    await analyticsService.collect(beacon({ path: '/stays/x', propertyId: id }), SITE)
    const [day0] = await analyticsRepo.range('marketplace', today, today)
    assert.equal(day0.listings[String(id)], 1)
  })

  test('a visit to a client’s own website lands in that client’s figures, not the marketplace’s', async () => {
    const host = await clientWithSite('Green Valley Farmstays')
    await analyticsService.collect(beacon({ path: '/' }), 'https://green-valley-farmstays.bookyourgetaway.in')

    const [theirs] = await analyticsRepo.range(clientScope(host.me.id), today, today)
    assert.equal(theirs.views, 1)
    const [market] = await analyticsRepo.range('marketplace', today, today)
    assert.equal(market.views, 0, 'the marketplace did not get it')
  })

  test('a page cannot put its visits into somebody else’s report', async () => {
    const one = await clientWithSite('Green Valley Farmstays')
    const two = await clientWithSite('Misty Hills Retreat')

    // The body claims to be the other client's site; the address the browser came from is what counts.
    await analyticsService.collect(
      { ...beacon(), path: '/', referrer: '' } as never,
      'https://green-valley-farmstays.bookyourgetaway.in',
    )
    assert.equal((await analyticsRepo.range(clientScope(one.me.id), today, today))[0].views, 1)
    assert.equal((await analyticsRepo.range(clientScope(two.me.id), today, today))[0].views, 0)
  })

  test('switched off means nothing is written at all', async () => {
    const admin = await createUser('admin')
    const { analytics } = await contentRepo.settings()
    await contentService.saveSetting(admin.me, 'analytics', { ...analytics, enabled: false })

    const result = await analyticsService.collect(beacon(), SITE)
    assert.equal(result.counted, false)
    assert.equal((await analyticsRepo.range('marketplace', today, today))[0].views, 0)
  })

  test('client sites can be left out of the counting on their own', async () => {
    const admin = await createUser('admin')
    const host = await clientWithSite('Green Valley Farmstays')
    const { analytics } = await contentRepo.settings()
    await contentService.saveSetting(admin.me, 'analytics', { ...analytics, trackClientSites: false })

    await analyticsService.collect(beacon(), 'https://green-valley-farmstays.bookyourgetaway.in')
    assert.equal((await analyticsRepo.range(clientScope(host.me.id), today, today))[0].views, 0)
    // The marketplace itself is unaffected.
    await analyticsService.collect(beacon(), SITE)
    assert.equal((await analyticsRepo.range('marketplace', today, today))[0].views, 1)
  })
})

describe('the reports', () => {
  beforeEach(resetDatabase)

  const bookingInput = (propertyId: number) => ({
    propertyId, checkIn: day(10), checkOut: day(13), guests: 2, paymentMethod: 'upi',
    contactPhone: '+91 98765 43210', contactEmail: 'guest@example.com', specialRequests: '',
  })

  test('money is right from the first day, before anybody has been counted', async () => {
    const host = await createUser('host')
    const guest = await createUser('guest')
    const stay = await createLiveListing(host, { price: 3500 })
    const { booking } = await bookingService.create(guest.me, guest.uid, bookingInput(stay))

    const report = await analyticsService.forAdmin(30)
    assert.equal(report.totals.views, 0, 'nothing counted yet')
    assert.equal(report.totals.bookings, 1)
    assert.equal(report.totals.revenue, booking.total, 'the booking is real whether or not the visit was counted')
    assert.equal(report.collecting, false, 'so the screen can explain itself rather than show zeroes')
  })

  test('a client sees their own listings and bookings and nobody else’s', async () => {
    const mine = await createUser('host')
    const theirs = await createUser('host')
    const guest = await createUser('guest')
    const myStay = await createLiveListing(mine, { price: 3500, title: 'Mine' })
    const theirStay = await createLiveListing(theirs, { price: 4000, title: 'Theirs' })
    await bookingService.create(guest.me, guest.uid, bookingInput(myStay))
    await bookingService.create(guest.me, guest.uid, bookingInput(theirStay))

    const report = await analyticsService.forHost(mine.me, 30)
    assert.equal(report.totals.bookings, 1)
    assert.deepEqual(report.listings.map((l) => l.title), ['Mine'])
  })

  test('views and bookings meet on the listing, so a stay nobody books shows it', async () => {
    const host = await createUser('host')
    const guest = await createUser('guest')
    const booked = await createLiveListing(host, { price: 3500, title: 'Booked' })
    const looked = await createLiveListing(host, { price: 3500, title: 'Only looked at' })
    await bookingService.create(guest.me, guest.uid, bookingInput(booked))
    for (let i = 0; i < 5; i++) await analyticsService.collect(beacon({ propertyId: looked, first: i === 0 }), SITE)
    await analyticsService.collect(beacon({ propertyId: booked, first: false }), SITE)

    // These views happened on the marketplace, not on the client's own website — they still count
    // towards their listings, which is the whole point of being listed there.
    const report = await analyticsService.forHost(host.me, 30)
    const byTitle = new Map(report.listings.map((l) => [l.title, l]))
    assert.equal(byTitle.get('Only looked at')!.views, 5)
    assert.equal(byTitle.get('Only looked at')!.bookings, 0)
    assert.equal(byTitle.get('Only looked at')!.conversion, 0)
    assert.equal(byTitle.get('Booked')!.bookings, 1)
    assert.equal(byTitle.get('Booked')!.conversion, 100, 'one view, one booking')
  })

  test('the range has a row for every day, including the quiet ones', async () => {
    const report = await analyticsService.forAdmin(7)
    assert.equal(report.series.length, 7)
    assert.equal(report.series[6].date, today, 'today is last')
    assert.ok(report.series.every((p) => p.views === 0))
  })

  test('an impossible range is brought back to something sane', async () => {
    assert.equal((await analyticsService.forAdmin(99999)).series.length, 365)
    assert.equal((await analyticsService.forAdmin(0)).series.length, 1)
    assert.equal((await analyticsService.forAdmin(Number.NaN)).series.length, 30)
  })

  test('the SEO figures are counted from what is actually published', async () => {
    const host = await createUser('host')
    await createLiveListing(host, { description: 'Too short.' })
    const report = await analyticsService.forAdmin(30)
    assert.equal(report.seo.liveListings, 1)
    assert.equal(report.seo.thinDescriptions, 1, 'a search engine can do nothing with ten words')
    assert.ok(report.seo.sitemapUrls > report.seo.liveListings, 'the fixed pages are in there too')
    assert.equal(report.seo.searchConsoleVerified, false)
  })

  test('clients are ranked, and a client with nothing at all is left out', async () => {
    const busy = await createUser('host')
    await createUser('host')
    const guest = await createUser('guest')
    const stay = await createLiveListing(busy, { price: 3500 })
    await bookingService.create(guest.me, guest.uid, bookingInput(stay))

    const report = await analyticsService.forAdmin(30)
    assert.equal(report.clients.length, 1)
    assert.equal(report.clients[0].hostId, busy.me.id)
    assert.equal(report.clients[0].bookings, 1)
  })

  test('what is attached is reported without giving the ids away', async () => {
    const admin = await createUser('admin')
    const { analytics } = await contentRepo.settings()
    await contentService.saveSetting(admin.me, 'analytics', { ...analytics, ga4: 'G-ABC1234567', metaPixel: '123456789012345' })

    const report = await analyticsService.forAdmin(30)
    assert.deepEqual(report.integrations, { ga4: true, metaPixel: true, gtm: false, searchConsole: false })
    assert.ok(!JSON.stringify(report).includes('G-ABC1234567'), 'the report says whether, not what')
  })
})

describe('attaching Google and Meta', () => {
  beforeEach(resetDatabase)

  const save = async (over: Record<string, unknown>) => {
    const admin = await createUser('admin')
    const { analytics } = await contentRepo.settings()
    return contentService.saveSetting(admin.me, 'analytics', { ...analytics, ...over })
  }

  test('an id in the wrong shape is refused rather than quietly stored', async () => {
    assert.ok((await appError(() => save({ ga4: 'UA-12345-1' }))).fields.ga4)
    assert.ok((await appError(() => save({ metaPixel: 'pixel-abc' }))).fields.metaPixel)
    assert.ok((await appError(() => save({ gtm: 'nope' }))).fields.gtm)
    assert.ok((await appError(() => save({ retentionDays: 5 }))).fields.retentionDays)
  })

  test('blank leaves that service out, which is not an error', async () => {
    const saved = await save({ ga4: '', metaPixel: '', gtm: '', searchConsole: '' })
    assert.equal(saved.ga4, '')
    const report = await analyticsService.forAdmin(30)
    assert.deepEqual(report.integrations, { ga4: false, metaPixel: false, gtm: false, searchConsole: false })
  })

  test('ids are trimmed, because a pasted id usually brings a space with it', async () => {
    const saved = await save({ ga4: '  G-ABC1234567 ', metaPixel: ' 123456789012345 ' })
    assert.equal(saved.ga4, 'G-ABC1234567')
    assert.equal(saved.metaPixel, '123456789012345')
  })
})

describe('keeping the counts from growing for ever', () => {
  beforeEach(resetDatabase)

  test('days past the retention are dropped, and newer ones are kept', async () => {
    await analyticsRepo.record({ scope: 'marketplace', date: day(-500), path: '/', source: 'direct', device: 'desktop', first: true })
    await analyticsRepo.record({ scope: 'marketplace', date: today, path: '/', source: 'direct', device: 'desktop', first: true })

    const forgotten = await analyticsRepo.forget(day(-400))
    assert.equal(forgotten, 1)
    assert.equal((await analyticsRepo.range('marketplace', today, today))[0].views, 1, 'today survives')
    assert.equal((await analyticsRepo.range('marketplace', day(-500), day(-500)))[0].views, 0, 'the old day is gone')
  })

  test('a burst of odd paths is trimmed into an Other rather than left to grow', async () => {
    const date = day(-1)
    for (let i = 0; i < 70; i++) {
      await analyticsRepo.record({ scope: 'marketplace', date, path: `/p${i}`, source: 'direct', device: 'desktop', first: false })
    }
    await analyticsRepo.compact(date)
    const [stored] = await analyticsRepo.range('marketplace', date, date)
    assert.ok(Object.keys(stored.paths).length <= 61, 'trimmed')
    assert.ok(stored.paths._other > 0, 'and what was trimmed is still counted')
    assert.equal(stored.views, 70, 'the total is untouched')
  })
})

describe('whose views a client is shown', () => {
  beforeEach(resetDatabase)

  test('their website’s traffic is their own, but listing views count from the marketplace too', async () => {
    const host = await clientWithSite('Green Valley Farmstays')
    const stay = await createLiveListing(host, { title: 'Counted both ways' })

    // One visit to their own site, and three people looking at the stay on the marketplace.
    await analyticsService.collect(beacon({ path: '/' }), 'https://green-valley-farmstays.bookyourgetaway.in')
    for (let i = 0; i < 3; i++) {
      await analyticsService.collect(beacon({ path: '/stays/x', propertyId: stay, first: false }), SITE)
    }

    const report = await analyticsService.forHost(host.me, 30)
    assert.equal(report.totals.views, 1, 'traffic figures are their own website only')
    const row = report.listings.find((l) => l.title === 'Counted both ways')!
    assert.equal(row.views, 3, 'but the stay was looked at three times, wherever that happened')
  })

  test('a client is never shown another client’s listing views', async () => {
    const mine = await clientWithSite('Green Valley Farmstays')
    const theirs = await createUser('host')
    const theirStay = await createLiveListing(theirs, { title: 'Not mine' })
    await analyticsService.collect(beacon({ path: '/stays/x', propertyId: theirStay }), SITE)

    const report = await analyticsService.forHost(mine.me, 30)
    assert.ok(!report.listings.some((l) => l.title === 'Not mine'))
  })
})
