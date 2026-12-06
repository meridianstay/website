import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { maskContacts, threadId } from '@meridian/shared'
import { messageService } from '../services/messages'
import { bookingService } from '../services/bookings'
import { threadsRepo, bookingsRepo } from '../repositories'
import { appError, createLiveListing, createUser, day, insertBooking, resetDatabase } from './helpers'

// Guests asking owners questions. Two things matter: who can read a conversation, and that the
// conversation is not an easy way around the commission the free plan earns from.

describe('covering up ways to be reached off the platform', () => {
  test('a phone number, however it is written, is hidden', () => {
    for (const written of ['9876543210', '+91 98765 43210', '98765-43210', '0 98765 43210', '(987) 654-3210']) {
      const { body, masked } = maskContacts(`Call me on ${written}`)
      assert.equal(masked, true, written)
      assert.match(body, /\[number hidden\]/, written)
      assert.doesNotMatch(body, /\d{5}/, written)
    }
  })

  test('an email address and a UPI handle are hidden', () => {
    assert.match(maskContacts('write to me@example.com').body, /\[email hidden\]/)
    assert.match(maskContacts('pay me at meera@okhdfc').body, /\[contact hidden\]/)
  })

  test('a number spelled out to get past it is hidden too', () => {
    const { body, masked } = maskContacts('my number is nine eight seven six five four three two')
    assert.equal(masked, true)
    assert.match(body, /\[number hidden\]/)
  })

  test('ordinary writing is left exactly alone', () => {
    for (const plain of [
      'Is the pool heated in December?',
      'We are 4 adults and 2 children.',
      'Check-in at 2pm works for us.',
      'The rate is 6500 a night, yes?',
    ]) {
      const { body, masked } = maskContacts(plain)
      assert.equal(body, plain, plain)
      assert.equal(masked, false, plain)
    }
  })
})

describe('a conversation between a guest and an owner', () => {
  beforeEach(resetDatabase)

  test('a guest writes to a stay and the owner sees it waiting', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host, { title: 'Coffee Estate Bungalow' })

    const thread = await messageService.send(guest.me, { propertyId: id, body: 'Is the pool heated in December?' })
    assert.equal(thread.messages.length, 1)
    assert.equal(thread.messages[0].from, 'guest')
    assert.equal(thread.property.title, 'Coffee Estate Bungalow')

    const owners = await messageService.mine(host.me)
    assert.equal(owners.threads.length, 1)
    assert.equal(owners.unread, 1, 'the owner has one to read')
    assert.equal(owners.threads[0].lastMessage, 'Is the pool heated in December?')
  })

  test('opening a conversation clears it for whoever opened it, and nobody else', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    await messageService.send(guest.me, { propertyId: id, body: 'A question.' })

    await messageService.read(host.me, threadId(id, guest.me.id))
    assert.equal((await messageService.mine(host.me)).unread, 0)

    await messageService.send(host.me, { threadId: threadId(id, guest.me.id), body: 'An answer.' })
    assert.equal((await messageService.mine(guest.me)).unread, 1, 'now the guest has one')
    assert.equal((await messageService.mine(host.me)).unread, 0)
  })

  test('a second question continues the same conversation rather than starting another', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    await messageService.send(guest.me, { propertyId: id, body: 'First.' })
    await messageService.send(guest.me, { propertyId: id, body: 'Second.' })

    const mine = await messageService.mine(guest.me)
    assert.equal(mine.threads.length, 1)
    assert.equal((await messageService.read(guest.me, mine.threads[0].id)).messages.length, 2)
  })

  test('nobody else can read it, even another owner', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const stranger = await createUser('host')
    const id = await createLiveListing(host)
    const thread = await messageService.send(guest.me, { propertyId: id, body: 'Private.' })

    assert.equal((await appError(() => messageService.read(stranger.me, thread.id))).status, 403)
    assert.equal((await appError(() => messageService.send(stranger.me, { threadId: thread.id, body: 'Butting in.' }))).status, 403)
    assert.equal((await messageService.mine(stranger.me)).threads.length, 0)
  })

  test('your team can read every conversation without clearing it for the two in it', async () => {
    const admin = await createUser('admin')
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    const thread = await messageService.send(guest.me, { propertyId: id, body: 'A question.' })

    const seen = await messageService.read(admin.me, thread.id)
    assert.equal(seen.messages.length, 1)
    assert.equal((await messageService.mine(host.me)).unread, 1, 'still waiting for the owner')
    assert.equal((await messageService.forAdmin()).length, 1)
  })

  test('an owner cannot start a conversation with themselves about their own stay', async () => {
    const host = await createUser('host')
    const id = await createLiveListing(host)
    assert.match((await appError(() => messageService.send(host.me, { propertyId: id, body: 'Hello me.' }))).message, /your own stay/i)
  })

  test('a stay that is not live cannot be written to', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    const { propertiesRepo } = await import('../repositories')
    await propertiesRepo.ref(id).update({ status: 'Pending' })
    assert.equal((await appError(() => messageService.send(guest.me, { propertyId: id, body: 'Hello?' }))).status, 404)
  })

  test('an empty message is refused', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    assert.ok((await appError(() => messageService.send(guest.me, { propertyId: id, body: '   ' }))).fields.body)
  })
})

describe('contact details in a conversation', () => {
  beforeEach(resetDatabase)

  test('are covered up before there is a booking between the two', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)

    const thread = await messageService.send(guest.me, { propertyId: id, body: 'Ring me on 9876543210 and we can settle it directly.' })
    assert.match(thread.messages[0].body, /\[number hidden\]/)
    assert.equal(thread.messages[0].masked, true, 'and the sender is told it happened')
  })

  test('are left alone once a booking is confirmed, since both sides already have them', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    await messageService.send(guest.me, { propertyId: id, body: 'Before.' })

    // A real, paid stay between the two.
    await insertBooking(id, guest, day(-9), day(-7))
    await messageService.markBooked(id, guest.me.id)

    const thread = await messageService.send(guest.me, { threadId: threadId(id, guest.me.id), body: 'I am on 9876543210 if you need me at check-in.' })
    const last = thread.messages[thread.messages.length - 1]
    assert.match(last.body, /9876543210/)
    assert.equal(last.masked, false)
  })

  test('a booking confirmed later unmasks the conversation from then on', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    const before = await messageService.send(guest.me, { propertyId: id, body: 'Call 9876543210?' })
    assert.match(before.messages[0].body, /\[number hidden\]/)

    await insertBooking(id, guest, day(-9), day(-7))
    const after = await messageService.send(guest.me, { threadId: threadId(id, guest.me.id), body: 'Now: 9876543210' })
    assert.match(after.messages[after.messages.length - 1].body, /9876543210/)
    assert.equal((await threadsRepo.find(threadId(id, guest.me.id)))!.booked, true)
    // What was already covered up stays covered up: a message is not rewritten after it was sent.
    assert.match(after.messages[0].body, /\[number hidden\]/)
    void bookingsRepo
    void bookingService
  })
})
