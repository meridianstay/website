import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { REVIEW_REPLY_LIMIT } from '@meridian/shared'
import { propertiesRepo, reviewsRepo } from '../repositories'
import { reviewService, reviewerName } from '../services/reviews'
import { col, C } from '../store/db'
import { appError, createLiveListing, createUser, day, insertBooking, resetDatabase } from './helpers'

const rating = async (id: number) => {
  const p = (await propertiesRepo.get(id))!
  return { avg: p.ratingAvg, count: p.reviewCount }
}
const slugOf = async (id: number) => (await propertiesRepo.get(id))!.slug

describe('reviews', () => {
  beforeEach(resetDatabase)

  test('shortens the author name', () => {
    assert.equal(reviewerName('Priya Natarajan'), 'Priya N.')
    assert.equal(reviewerName('Cher'), 'Cher')
  })

  test('only after a finished stay, and once per booking', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    const slug = await slugOf(id)
    const upcoming = await insertBooking(id, guest, day(5), day(7))
    const finished = await insertBooking(id, guest, day(-7), day(-5))
    const review = { rating: 5, comment: 'Wonderful quiet stay, would return.' }
    assert.equal((await appError(() => reviewService.post(guest.me, slug, { ...review, bookingCode: upcoming }))).status, 403)
    await reviewService.post(guest.me, slug, { ...review, bookingCode: finished })
    assert.equal((await appError(() => reviewService.post(guest.me, slug, { ...review, bookingCode: finished }))).status, 403)
  })

  test('keeps the rating in step when reviews are posted, hidden and restored', async () => {
    const host = await createUser('host')
    const admin = await createUser('admin')
    const [a, b] = [await createUser(), await createUser()]
    const id = await createLiveListing(host)
    const slug = await slugOf(id)
    await reviewService.post(a.me, slug, { bookingCode: await insertBooking(id, a, day(-10), day(-8)), rating: 5, comment: 'Perfect in every way.' })
    await reviewService.post(b.me, slug, { bookingCode: await insertBooking(id, b, day(-6), day(-4)), rating: 3, comment: 'Nice but a bit noisy.' })
    assert.deepEqual(await rating(id), { avg: 4, count: 2 })

    const reviewId = (await col(C.reviews).where('rating', '==', 3).get()).docs[0].data().id as number
    await reviewService.setHidden(admin.me, reviewId, true)
    assert.deepEqual(await rating(id), { avg: 5, count: 1 })
    assert.equal((await reviewsRepo.visibleForProperty(id)).length, 1)
    assert.equal((await appError(() => reviewService.setHidden(admin.me, reviewId, true))).status, 400)
    await reviewService.setHidden(admin.me, reviewId, false)
    assert.deepEqual(await rating(id), { avg: 4, count: 2 })
  })

  test('the owner sees reviews of their own stays, and nobody else’s', async () => {
    const [mine, theirs] = [await createUser('host'), await createUser('host')]
    const guest = await createUser()
    const [a, b] = [await createLiveListing(mine), await createLiveListing(theirs)]
    await reviewService.post(guest.me, await slugOf(a), { bookingCode: await insertBooking(a, guest, day(-9), day(-7)), rating: 5, comment: 'The view alone was worth it.' })
    await reviewService.post(guest.me, await slugOf(b), { bookingCode: await insertBooking(b, guest, day(-6), day(-4)), rating: 4, comment: 'Comfortable and very clean.' })

    const ours = await reviewService.mine(mine.me)
    assert.equal(ours.length, 1)
    assert.equal(ours[0].propertyId, a)
    assert.equal(ours[0].reply, null)
    assert.equal((await reviewService.mine(theirs.me)).length, 1)
  })

  test('the owner can reply, change it and take it down; another owner cannot', async () => {
    const [owner, stranger] = [await createUser('host'), await createUser('host')]
    const guest = await createUser()
    const id = await createLiveListing(owner)
    await reviewService.post(guest.me, await slugOf(id), { bookingCode: await insertBooking(id, guest, day(-8), day(-6)), rating: 4, comment: 'Lovely, though the wifi dropped.' })
    const reviewId = (await reviewService.mine(owner.me))[0].id

    assert.equal((await appError(() => reviewService.reply(stranger.me, reviewId, 'Thanks!'))).status, 403)
    assert.equal((await appError(() => reviewService.reply(owner.me, 999999, 'Thanks!'))).status, 404)

    await reviewService.reply(owner.me, reviewId, 'Thank you — the router has been replaced since.')
    let posted = (await reviewService.mine(owner.me))[0]
    assert.equal(posted.reply, 'Thank you — the router has been replaced since.')
    assert.ok(posted.repliedAt)

    // A reply is public, so an owner who said the wrong thing can withdraw it.
    await reviewService.reply(owner.me, reviewId, '')
    posted = (await reviewService.mine(owner.me))[0]
    assert.equal(posted.reply, null)
    assert.equal(posted.repliedAt, null)
  })

  test('the reply a guest reads on the listing is the one the owner wrote', async () => {
    const owner = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(owner)
    await reviewService.post(guest.me, await slugOf(id), { bookingCode: await insertBooking(id, guest, day(-8), day(-6)), rating: 5, comment: 'Everything was as described.' })
    await reviewService.reply(owner.me, (await reviewService.mine(owner.me))[0].id, 'Glad you enjoyed it. Come back in the monsoon.')
    const [visible] = await reviewsRepo.visibleForProperty(id)
    assert.equal(visible.reply, 'Glad you enjoyed it. Come back in the monsoon.')
  })

  test('a reply that is too long is refused', async () => {
    const owner = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(owner)
    await reviewService.post(guest.me, await slugOf(id), { bookingCode: await insertBooking(id, guest, day(-8), day(-6)), rating: 5, comment: 'No complaints at all.' })
    const reviewId = (await reviewService.mine(owner.me))[0].id
    assert.ok((await appError(() => reviewService.reply(owner.me, reviewId, 'x'.repeat(REVIEW_REPLY_LIMIT + 1)))).fields.reply)
  })

  test('validates ratings and comment', async () => {
    const guest = await createUser()
    const err = await appError(() => reviewService.post(guest.me, 'any', { bookingCode: 'x', rating: 6, comment: 'short' }))
    assert.ok(err.fields.propertyRating)
    assert.ok(err.fields.comment)
  })
})

describe('the reviews a guest has written', () => {
  beforeEach(resetDatabase)

  test('their own, newest first, with the stay named', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const stranger = await createUser()
    const first = await createLiveListing(host, { title: 'Coorg coffee bungalow' })
    const second = await createLiveListing(host, { title: 'Chikmagalur hill cottage' })

    await reviewService.post(guest.me, await slugOf(first), { bookingCode: await insertBooking(first, guest, day(-20), day(-18)), rating: 4, comment: 'Woke up in the clouds.' })
    await reviewService.post(guest.me, await slugOf(second), { bookingCode: await insertBooking(second, guest, day(-6), day(-4)), rating: 5, comment: 'The best coffee of my life.' })
    await reviewService.post(stranger.me, await slugOf(first), { bookingCode: await insertBooking(first, stranger, day(-9), day(-7)), rating: 2, comment: 'Not what the photos showed.' })

    const mine = await reviewsRepo.byAuthor(guest.me.id)
    assert.equal(mine.length, 2, 'not the stranger’s')
    assert.equal(mine[0].property.title, 'Chikmagalur hill cottage', 'newest first')
    assert.equal(mine[0].rating, 5)
    assert.ok(mine[0].property.slug && mine[0].property.location, 'enough to link to the stay')
    assert.equal(mine[0].hidden, false)
    assert.equal((await reviewsRepo.byAuthor(stranger.me.id)).length, 1)
  })

  test('a hidden review is still theirs to see, and says so', async () => {
    const host = await createUser('host')
    const admin = await createUser('admin')
    const guest = await createUser()
    const id = await createLiveListing(host)
    await reviewService.post(guest.me, await slugOf(id), { bookingCode: await insertBooking(id, guest, day(-5), day(-3)), rating: 1, comment: 'Unrepeatable language about the host.' })

    const [written] = await reviewsRepo.byAuthor(guest.me.id)
    await reviewService.setHidden(admin.me, written.id, true)
    const [after] = await reviewsRepo.byAuthor(guest.me.id)
    assert.equal(after.hidden, true)
    assert.equal((await reviewsRepo.visibleForProperty(id)).length, 0, 'but nobody else sees it')
  })

  test('a guest who has written nothing gets an empty list, not an error', async () => {
    const guest = await createUser()
    assert.deepEqual(await reviewsRepo.byAuthor(guest.me.id), [])
  })
})
