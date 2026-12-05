import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../app'
import { propertiesRepo } from '../repositories'
import { createLiveListing, createUser, resetDatabase } from './helpers'

// What a pasted link looks like in WhatsApp. The apps are single-page, so the HTML they are served
// from carries one set of tags and every stay shared anywhere showed the same card. These are the
// tags a crawler is given instead.

const preview = async (path: string, host = 'bookyourgetaway.in') =>
  (await app.request(`/api/preview${path}`, { headers: { 'x-forwarded-host': host, 'x-forwarded-proto': 'https' } })).text()

const tag = (html: string, property: string) =>
  new RegExp(`<meta (?:property|name)="${property}" content="([^"]*)"`).exec(html)?.[1] ?? null

const slugOf = async (id: number) => (await propertiesRepo.get(id))!.slug

describe('link previews', () => {
  beforeEach(resetDatabase)

  test('a stay is named, priced and pictured in its own card', async () => {
    const host = await createUser('host')
    const id = await createLiveListing(host, {
      title: 'Coffee Estate Bungalow', price: 6500, city: 'Coorg', region: 'Karnataka',
      description: 'A century-old planter’s bungalow on a working coffee estate, with a veranda over the valley.',
    })
    const html = await preview(`/stays/${await slugOf(id)}`)

    assert.match(tag(html, 'og:title')!, /Coffee Estate Bungalow/)
    assert.match(tag(html, 'og:title')!, /Coorg, Karnataka/, 'where it is, which is what a reader asks first')
    assert.match(tag(html, 'og:description')!, /₹6,500 a night/)
    assert.equal(tag(html, 'og:type'), 'product')
    assert.ok(tag(html, 'og:image'), 'a photograph, or the card is a grey box')
    assert.equal(tag(html, 'twitter:card'), 'summary_large_image')
    assert.match(html, /<link rel="canonical" href="https:\/\/bookyourgetaway\.in\/stays\//)
  })

  test('a person who lands on it is moved straight to the real page', async () => {
    const host = await createUser('host')
    const html = await preview(`/stays/${await slugOf(await createLiveListing(host))}`)
    assert.match(html, /http-equiv="refresh" content="0; url=https:\/\/bookyourgetaway\.in\/stays\//)
    assert.match(html, /<a href="https:\/\/bookyourgetaway\.in\/stays\//, 'and a link for anything that ignores the refresh')
  })

  test('a stay that is not live is not described to a crawler', async () => {
    const host = await createUser('host')
    const id = await createLiveListing(host, { title: 'Secret Retreat' })
    await propertiesRepo.ref(id).update({ status: 'Pending' })
    const html = await preview(`/stays/${await slugOf(id)}`)
    assert.doesNotMatch(html, /Secret Retreat/, 'it falls back to the site card')
  })

  test('an address that means nothing still returns a usable card, never an error', async () => {
    const html = await preview('/stays/not-a-real-stay')
    assert.ok(tag(html, 'og:title'), 'a card for the site itself')
    assert.doesNotMatch(html, /undefined|null/)
  })

  test('a stay’s own words cannot break out of the tag', async () => {
    const host = await createUser('host')
    const id = await createLiveListing(host, {
      title: 'The "Big" House',
      description: 'Mind the <script>alert(1)</script> and the "quotes".',
    })
    const html = await preview(`/stays/${await slugOf(id)}`)
    assert.doesNotMatch(html, /<script>alert/, 'no markup escapes into the document')
    assert.match(tag(html, 'og:title')!, /&quot;Big&quot;/)
  })

  test('a long description is cut to something a chat will show whole', async () => {
    const host = await createUser('host')
    const id = await createLiveListing(host, { description: 'word '.repeat(300) })
    const html = await preview(`/stays/${await slugOf(id)}`)
    assert.ok(tag(html, 'og:description')!.length <= 201, 'trimmed on a word boundary')
  })

  test('a published page gets its own title and opening line', async () => {
    const html = await preview('/help')
    assert.match(tag(html, 'og:title')!, /Help/)
    assert.equal(tag(html, 'og:type'), 'article')
  })
})
