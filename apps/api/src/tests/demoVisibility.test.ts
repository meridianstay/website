import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultLaunchSettings, type Me, type PropertySummary } from '@meridian/shared'
import { app } from '../app'
import { authService } from '../services/auth'
import { contentRepo, propertiesRepo, statsRepo, toMe, type UserDoc } from '../repositories'
import { C, col, nextId, nowISO } from '../store/db'
import { auth } from '../store/firebase'
import { forgetDemoAccounts } from '../store/demoVisibility'
import { createLiveListing, createUser, phoneIdToken, resetDatabase, type TestUser } from './helpers'

/*
 * The site keeps the seed's stays after it opens — they are what a demo sign-in is for — and shows
 * them to nobody else. What is protected here is that second half, from both directions: an
 * ordinary visitor meets none of it anywhere the website looks, and somebody signed in with a demo
 * account still meets all of it.
 *
 * The direction that matters is the first one. A gap there puts an invented farmstay in front of a
 * stranger who can try to book it.
 */

/** An account the rest of the site recognises as the seed's, by its `demo-` sign-in. */
async function demoUser(key: string, role: 'host' | 'guest', phone: string | null = null): Promise<TestUser> {
  const id = await nextId('users')
  const doc: UserDoc = {
    id, uid: `demo-${key}`, name: `Demo ${key}`, email: null, phone, role, avatarUrl: null,
    createdAt: nowISO(), suspendedAt: null, sessionsRevokedAt: null,
  }
  await col(C.users).doc(doc.uid).set(doc)
  forgetDemoAccounts()
  return { me: toMe(doc) as Me, uid: doc.uid, doc }
}

/**
 * Opening day, done. Until it arrives everyone through the shutter is an admin or holding the
 * preview key, so the demo content is shown to all of them on purpose; these tests are about the
 * site afterwards, when a stranger can walk in.
 */
const openTheSite = () => contentRepo.saveSetting('launch', { ...defaultLaunchSettings, enabled: false }, 1)

/** A real owner and a demo owner with one live stay each, as a launched site would have. */
async function bothKinds() {
  const real = await createUser('host')
  const demo = await demoUser('meera', 'host')
  const realStay = await createLiveListing(real, { title: 'Real Cottage', city: 'Wayanad', region: 'Kerala' })
  const demoStay = await createLiveListing(demo, { title: 'Demo Farmstay', city: 'Chikmagalur', region: 'Karnataka' })
  return { real, demo, realStay, demoStay }
}

const titles = (rows: PropertySummary[]) => rows.map((p) => p.title)

describe('what an ordinary visitor is shown, once the site has opened', () => {
  beforeEach(async () => { await resetDatabase(); await openTheSite() })

  test('search leaves the seed’s stays out and keeps the real ones', async () => {
    await bothKinds()
    assert.deepEqual(titles(await propertiesRepo.search({ limit: 50 })), ['Real Cottage'])
  })

  test('the place lists are drawn only from what can be reached', async () => {
    await bothKinds()
    assert.deepEqual(await propertiesRepo.locations(), ['Wayanad, Kerala'])
    const places = (await propertiesRepo.destinations()).map((d) => d.name)
    assert.ok(places.includes('Wayanad'), 'the real city should be offered')
    assert.ok(!places.includes('Chikmagalur'), 'the demo city should not be offered')
  })

  test('"similar stays" never reaches across to a demo one', async () => {
    const { realStay, demoStay } = await bothKinds()
    const near = await propertiesRepo.similar((await propertiesRepo.get(demoStay))!)
    assert.deepEqual(titles(near), ['Real Cottage'])
    assert.deepEqual(titles(await propertiesRepo.similar((await propertiesRepo.get(realStay))!)), [])
  })

  test('the website’s own search endpoint answers the same way', async () => {
    await bothKinds()
    const { properties } = (await (await app.request('/api/properties?limit=50')).json()) as { properties: PropertySummary[] }
    assert.deepEqual(titles(properties), ['Real Cottage'])
  })

  test('a demo stay’s own address is a dead end', async () => {
    const { demoStay, realStay } = await bothKinds()
    const slug = async (id: number) => (await propertiesRepo.get(id))!.slug
    assert.equal((await app.request(`/api/properties/${await slug(demoStay)}`)).status, 404)
    assert.equal((await app.request(`/api/properties/${await slug(realStay)}`)).status, 200)
  })

  test('the sitemap offers crawlers no demo stay', async () => {
    const { demoStay, realStay } = await bothKinds()
    const slug = async (id: number) => (await propertiesRepo.get(id))!.slug
    const xml = await (await app.request('/api/sitemap.xml')).text()
    assert.ok(xml.includes(`/stays/${await slug(realStay)}`), 'the real stay belongs in the sitemap')
    assert.ok(!xml.includes(await slug(demoStay)), 'the demo stay does not')
  })

  test('the About page counts only the stays a visitor can reach', async () => {
    await bothKinds()
    const shown = await statsRepo.aboutStats()
    assert.equal(shown.liveStays, 1)
    assert.equal(shown.hosts, 1)
    // Your own team is shown the real figure on the same numbers.
    assert.equal((await statsRepo.aboutStats(true)).liveStays, 2)
  })
})

describe('what a demo sign-in is shown', () => {
  beforeEach(async () => { await resetDatabase(); await openTheSite() })

  /** A signed-in demo guest, as a cookie header the app will accept. */
  async function demoSession(phone: string) {
    await auth.createUser({ uid: 'demo-priya', phoneNumber: phone }).catch(() => {})
    await demoUser('priya', 'guest', phone)
    const { cookie } = await authService.signIn(await phoneIdToken(phone), 'guest')
    return { Cookie: `ms_session=${cookie}` }
  }

  test('sees every stay, the seed’s included', async () => {
    await bothKinds()
    const headers = await demoSession('+919000000011')
    const { properties } = (await (await app.request('/api/properties?limit=50', { headers })).json()) as { properties: PropertySummary[] }
    assert.deepEqual(titles(properties).sort(), ['Demo Farmstay', 'Real Cottage'])
  })

  test('can open a demo stay’s page, which a visitor cannot', async () => {
    const { demoStay } = await bothKinds()
    const slug = (await propertiesRepo.get(demoStay))!.slug
    const headers = await demoSession('+919000000011')
    assert.equal((await app.request(`/api/properties/${slug}`, { headers })).status, 200)
    assert.equal((await app.request(`/api/properties/${slug}`)).status, 404)
  })
})

describe('a site that never had a seed', () => {
  beforeEach(async () => { await resetDatabase(); await openTheSite() })

  test('hides nothing from anybody', async () => {
    const host = await createUser('host')
    await createLiveListing(host, { title: 'Only Cottage' })
    assert.deepEqual(titles(await propertiesRepo.search({ limit: 50 })), ['Only Cottage'])
    assert.deepEqual(titles(await propertiesRepo.search({ limit: 50, demo: true })), ['Only Cottage'])
  })
})

describe('while the website is still held behind its countdown', () => {
  beforeEach(resetDatabase)

  /*
   * The control centre hands out a preview link so a client can walk the site before it opens, and
   * a preview of an empty marketplace shows them nothing. Nobody is through the shutter by accident
   * at this point, so the demo stays are shown to whoever got here.
   */
  test('the demo stays are shown, so the preview link has something to show', async () => {
    await bothKinds()
    const { properties } = (await (await app.request('/api/properties?limit=50')).json()) as { properties: PropertySummary[] }
    assert.deepEqual(titles(properties).sort(), ['Demo Farmstay', 'Real Cottage'])
  })

  test('and they stop being shown the moment the site opens', async () => {
    await bothKinds()
    await openTheSite()
    const { properties } = (await (await app.request('/api/properties?limit=50')).json()) as { properties: PropertySummary[] }
    assert.deepEqual(titles(properties), ['Real Cottage'])
  })

  test('the sitemap holds no demo stay even now — a crawler has no preview to be shown', async () => {
    const { demoStay } = await bothKinds()
    const xml = await (await app.request('/api/sitemap.xml')).text()
    assert.ok(!xml.includes((await propertiesRepo.get(demoStay))!.slug))
  })
})
