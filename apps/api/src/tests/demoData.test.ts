import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultLaunchSettings, demoSummary, hasDemoData, previewLink, type DemoInventory, type LaunchSettings } from '@meridian/shared'
import { app } from '../app'
import { clearDemoData, demoDataPresent, demoInventory } from '../store/demoData'
import { C, col, nowISO } from '../store/db'
import { contentService } from '../services/content'
import { contentRepo } from '../repositories'
import { appError, createLiveListing, createUser, resetDatabase } from './helpers'

/*
 * Demo content is right for a preview and ruinous on opening day: a visitor who can see fifteen
 * invented farmstays can try to book one. Two rules are protected here. The clearance takes only
 * what the seed put there, never a real host's listing. And the website cannot be opened — by the
 * button, by the date, or by editing the setting — while any of it is still on the site.
 */

const launch = (over: Partial<LaunchSettings> = {}): LaunchSettings => ({ ...structuredClone(defaultLaunchSettings), ...over })

const past = launch({ enabled: true, date: '2020-01-15' })

/** A seeded account, recognised everywhere by its `demo-` sign-in. */
async function demoAccount(key: string, id: number) {
  await col(C.users).doc(`demo-${key}`).set({
    id, uid: `demo-${key}`, name: `Demo ${key}`, email: null, phone: `+9190000000${id}`, role: 'host',
    avatarUrl: null, createdAt: nowISO(), suspendedAt: null, sessionsRevokedAt: null,
  })
  return id
}

async function demoListing(hostId: number, id: number) {
  await col(C.properties).doc(String(id)).set({ id, hostId, slug: `demo-stay-${id}`, title: `Demo stay ${id}`, status: 'live' })
  return id
}

describe('what the seed left behind', () => {
  beforeEach(resetDatabase)

  test('a site with no demo accounts is reported clean', async () => {
    assert.equal(await demoDataPresent(), false)
    const found = await demoInventory()
    assert.equal(hasDemoData(found), false)
    assert.deepEqual(found, { accounts: 0, listings: 0, bookings: 0, reviews: 0, coupons: 0, promotions: 0 })
  })

  test('a real host and their listing are not mistaken for demo content', async () => {
    const host = await createUser('host')
    await createLiveListing(host)
    assert.equal(await demoDataPresent(), false)
    assert.equal((await demoInventory()).listings, 0)
  })

  test('listings are found through the account that owns them', async () => {
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)
    await demoListing(hostId, 9002)

    const found = await demoInventory()
    assert.equal(found.accounts, 1)
    assert.equal(found.listings, 2)
    assert.equal(hasDemoData(found), true)
    assert.equal(await demoDataPresent(), true)
  })

  test('bookings and reviews on a demo stay are counted with it', async () => {
    const hostId = await demoAccount('meera', 901)
    const propertyId = await demoListing(hostId, 9001)
    await col(C.bookings).doc('5001').set({ id: 5001, code: 'DEMO5001', propertyId, hostId, guestId: 901 })
    await col(C.reviews).doc('7001').set({ id: 7001, propertyId, userId: null, rating: 5 })

    const found = await demoInventory()
    assert.equal(found.bookings, 1)
    assert.equal(found.reviews, 1)
  })
})

describe('clearing it before the doors open', () => {
  beforeEach(resetDatabase)

  test('takes the demo stays and leaves a real one standing', async () => {
    const realHost = await createUser('host')
    const realId = await createLiveListing(realHost)
    const demoHostId = await demoAccount('meera', 901)
    await demoListing(demoHostId, 9001)

    const went = await clearDemoData()

    assert.equal(went.listings, 1)
    assert.equal(went.accounts, 1)
    assert.equal((await col(C.properties).doc(String(9001)).get()).exists, false, 'the demo stay should be gone')
    assert.equal((await col(C.properties).doc(String(realId)).get()).exists, true, 'the real stay should be untouched')
    assert.equal((await col(C.users).doc(realHost.uid).get()).exists, true, 'the real host should still have an account')
    assert.equal((await col(C.users).doc('demo-meera').get()).exists, false, 'the demo account should be gone')
  })

  test('leaves the site reporting itself clean afterwards', async () => {
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)
    await clearDemoData()

    assert.equal(await demoDataPresent(), false)
    assert.equal(hasDemoData(await demoInventory()), false)
  })

  test('says nothing went when there was nothing to take', async () => {
    const went = await clearDemoData()
    assert.equal(hasDemoData(went), false)
  })
})

describe('the website will not open onto demo data', () => {
  beforeEach(resetDatabase)

  test('switching the countdown off is refused while demo stays are up', async () => {
    const admin = await createUser('admin')
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)

    const err = await appError(() => contentService.saveSetting(admin.me, 'launch', { ...launch({ enabled: false }) }))
    assert.equal(err.status, 400)
    assert.match(err.message, /demo data/i)
  })

  test('an opening moment already gone by is refused the same way', async () => {
    const admin = await createUser('admin')
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)

    const err = await appError(() => contentService.saveSetting(admin.me, 'launch', { ...past }))
    assert.match(err.message, /demo data/i)
  })

  test('a date still ahead is allowed, because it opens nothing today', async () => {
    const admin = await createUser('admin')
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)

    await contentService.saveSetting(admin.me, 'launch', { ...launch({ enabled: true, date: '2099-01-15' }) })
    assert.equal((await contentRepo.settings()).launch.date, '2099-01-15')
  })

  test('once the demo data is gone the website can be opened', async () => {
    const admin = await createUser('admin')
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)
    await clearDemoData()

    await contentService.saveSetting(admin.me, 'launch', { ...launch({ enabled: false }) })
    assert.equal((await contentRepo.settings()).launch.enabled, false)
  })
})

describe('the shutter the server holds down itself', () => {
  beforeEach(resetDatabase)

  // Written straight to the store on purpose: the service refuses the very states these set up,
  // which is the point of the test below it.
  const setLaunch = (value: LaunchSettings) => contentRepo.saveSetting('launch', value, 1)
  const siteLaunch = async () => (await (await app.request('/api/site')).json()) as { demoHold: boolean }

  test('is not held on a site with no demo data', async () => {
    await setLaunch(past)
    assert.equal((await siteLaunch()).demoHold, false)
  })

  test('is held when the opening moment has passed with demo stays still up', async () => {
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)
    await setLaunch(past)

    assert.equal((await siteLaunch()).demoHold, true)
  })

  test('is not held before the opening moment — the countdown is doing that', async () => {
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)
    await setLaunch(launch({ enabled: true, date: '2099-01-15' }))

    assert.equal((await siteLaunch()).demoHold, false)
  })

  test('lifts as soon as the demo data is cleared', async () => {
    const hostId = await demoAccount('meera', 901)
    await demoListing(hostId, 9001)
    await setLaunch(past)
    assert.equal((await siteLaunch()).demoHold, true)

    await clearDemoData()
    assert.equal((await siteLaunch()).demoHold, false)
  })
})

describe('what the control centre shows', () => {
  test('the preview link is the site address with the key on the end', () => {
    assert.equal(previewLink('https://bookyourgetaway.in'), 'https://bookyourgetaway.in/?preview=1')
    assert.equal(previewLink('https://bookyourgetaway.in/'), 'https://bookyourgetaway.in/?preview=1')
    assert.equal(previewLink('https://bookyourgetaway.in', '/stays/pine-cottage'), 'https://bookyourgetaway.in/stays/pine-cottage?preview=1')
    assert.equal(previewLink('https://bookyourgetaway.in', '/search?city=Coorg'), 'https://bookyourgetaway.in/search?city=Coorg&preview=1')
  })

  test('the tally reads as a sentence, naming only what is there', () => {
    const none: DemoInventory = { accounts: 0, listings: 0, bookings: 0, reviews: 0, coupons: 0, promotions: 0 }
    assert.equal(demoSummary(none), 'nothing')
    assert.equal(demoSummary({ ...none, listings: 1 }), '1 listing')
    assert.equal(demoSummary({ ...none, listings: 15 }), '15 listings')
    assert.equal(demoSummary({ ...none, listings: 15, bookings: 28 }), '15 listings and 28 bookings')
    assert.equal(demoSummary({ ...none, listings: 15, bookings: 28, accounts: 16 }), '15 listings, 28 bookings and 16 demo accounts')
  })
})
