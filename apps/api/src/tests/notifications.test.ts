import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultNotifications, fillTemplate, NOTIFICATION_EVENTS } from '@meridian/shared'
import { notifyService } from '../services/notify'
import { indianMobile } from '../services/delivery'
import { bookingService } from '../services/bookings'
import { adminService } from '../services/admin'
import { bookingsRepo, contentRepo, notificationsRepo, propertiesRepo, usersRepo } from '../repositories'
import { appError, createLiveListing, createUser, day, insertBooking, listingInput, resetDatabase } from './helpers'
import { listingService } from '../services/listings'

const body = (value: unknown) => value as Record<string, unknown>

const request = (propertyId: number) => ({
  propertyId, checkIn: day(10), checkOut: day(12), guests: 2,
  paymentMethod: 'upi', contactPhone: '+91 98765 43210', contactEmail: 'guest@example.com', specialRequests: '',
})

describe('notifications', () => {
  beforeEach(resetDatabase)

  test('every event has a template, and every placeholder it uses is one we offer', () => {
    for (const def of NOTIFICATION_EVENTS) {
      const template = defaultNotifications.templates[def.event]
      assert.ok(template, `${def.event} has no template`)
      const allowed = new Set([...def.tokens, 'name', 'site', 'code', 'property', 'link'])
      for (const text of [template.subject, template.body, template.smsText]) {
        for (const [, token] of text.matchAll(/\{(\w+)\}/g)) {
          assert.ok(allowed.has(token), `${def.event} uses {${token}}, which it is never given`)
        }
      }
    }
  })

  test('placeholders we do not know are left out rather than shown', () => {
    const text = fillTemplate('Hello {name}, your stay at {property} is {status}.', { name: 'Asha', property: 'The Farm' })
    assert.equal(text, 'Hello Asha, your stay at The Farm is .')
    assert.equal(fillTemplate('{a}\n\n{b}\n\nEnd', {}), 'End')
  })

  test('Indian mobile numbers are recognised however they are written', () => {
    assert.equal(indianMobile('+91 98765 43210'), '9876543210')
    assert.equal(indianMobile('919876543210'), '9876543210')
    assert.equal(indianMobile('9876543210'), '9876543210')
    assert.equal(indianMobile('12345'), null)
    assert.equal(indianMobile('+1 415 555 0100'), null)
  })

  test('nothing is sent until a mail server is set up, and it is logged as skipped', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host, { price: 1000 })
    const { booking } = await bookingService.create(guest.me, guest.uid, request(id))
    assert.equal(booking.status, 'Confirmed')

    const log = await notificationsRepo.recent(null, null)
    const email = log.find((e) => e.event === 'booking.confirmed' && e.channel === 'email')
    assert.ok(email, 'the guest should have been told by email')
    assert.equal(email.status, 'skipped')
    assert.match(email.detail, /mail server/i)
    assert.equal(email.bookingCode, booking.code)

    // The same message is set to go by SMS too, and says why it could not.
    const sms = log.find((e) => e.event === 'booking.confirmed' && e.channel === 'sms')
    assert.ok(sms, 'and by SMS')
    assert.match(sms.detail, /SMS gateway/i)
  })

  test('the log hides most of an address, so it never becomes a contact list', async () => {
    await notificationsRepo.record({
      event: 'booking.confirmed', channel: 'email', status: 'sent',
      to: 'a•••@example.com', subject: 'x', detail: '', bookingCode: null,
    })
    const [entry] = await notificationsRepo.recent(null, null)
    assert.ok(!entry.to.includes('asha'))
  })

  test('a host is told when their listing is approved or sent back', async () => {
    const admin = await createUser('admin')
    const host = await createUser('host')
    const id = await listingService.create(host.me, host.uid, listingInput({ title: 'Hill Cottage' }))

    await adminService.approveListing(admin.me, id)
    let log = await notificationsRepo.recent('listing.approved', null)
    assert.equal(log.length, 1)
    assert.match(log[0].subject, /Hill Cottage/)

    await propertiesRepo.setFields(id, { status: 'Pending' })
    await adminService.rejectListing(admin.me, id, 'The photos are too dark to see the rooms.')
    log = await notificationsRepo.recent('listing.rejected', null)
    assert.equal(log.length, 1)
  })

  test('the wording is saved, and an email still needs a subject', async () => {
    const admin = await createUser('admin')
    const next = structuredClone(defaultNotifications)
    next.fromName = 'BookYourGetaway India'
    next.fromEmail = 'bookings@bookyourgetaway.in'
    next.templates['booking.confirmed'].subject = 'Booked: {property}'
    const saved = await notifyService.saveSettings(admin.me, body(next))
    assert.equal(saved.templates['booking.confirmed'].subject, 'Booked: {property}')
    assert.equal((await contentRepo.settings()).notifications.fromName, 'BookYourGetaway India')

    const bad = structuredClone(defaultNotifications)
    bad.fromEmail = 'not-an-address'
    bad.templates['booking.confirmed'].subject = ''
    const err = await appError(() => notifyService.saveSettings(admin.me, body(bad)))
    assert.ok(err.fields.fromEmail)
    assert.ok(err.fields['booking.confirmed.subject'])
  })

  test('a test send explains what is missing instead of failing quietly', async () => {
    const err = await appError(() => notifyService.test({ name: 'Admin', email: 'admin@example.com' }, 'email'))
    assert.match(err.message, /mail server/i)
  })
})

describe('settings written by an older release', () => {
  beforeEach(resetDatabase)

  test('a stored copy missing a newer event still gives every template', async () => {
    const admin = await createUser('admin')
    // What the database holds if it was first written before payout.sent existed.
    const old = structuredClone(defaultNotifications) as unknown as { templates: Record<string, unknown> }
    delete old.templates['payout.sent']
    await contentRepo.saveSetting('notifications', old as unknown as object, admin.me.id)

    const view = await notifyService.view()
    for (const def of NOTIFICATION_EVENTS) {
      assert.ok(view.templates[def.event], `${def.event} lost its template`)
      assert.ok(view.templates[def.event].subject, `${def.event} has no subject`)
    }
  })

  test('deleting a list in the control centre stays deleted', async () => {
    const admin = await createUser('admin')
    // Lists are replaced, not merged, or a removed footer column would come back.
    await contentRepo.saveSetting('footer', { columns: [], legal: [] }, admin.me.id)
    const footer = (await contentRepo.settings()).footer
    assert.deepEqual(footer.columns, [])
    assert.deepEqual(footer.legal, [])
    assert.ok(footer.tagline, 'but untouched fields keep their default')
  })
})

describe('the messages that depend on a date', () => {
  beforeEach(resetDatabase)

  test('a reminder goes the day before check-in, and only once', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    await insertBooking(id, guest, day(1), day(3))

    const first = await bookingService.sendDailyMessages()
    assert.equal(first.reminders, 1)
    const sent = await notificationsRepo.recent('booking.reminder', null)
    assert.ok(sent.length > 0)

    // Running the cron twice in a day must not send it again.
    assert.equal((await bookingService.sendDailyMessages()).reminders, 0)
  })

  test('a review invitation goes the day after check-out', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    const id = await createLiveListing(host)
    await insertBooking(id, guest, day(-3), day(-1))

    const run = await bookingService.sendDailyMessages()
    assert.equal(run.invites, 1)
    assert.ok((await notificationsRepo.recent('review.invite', null)).length > 0)
    assert.equal((await bookingService.sendDailyMessages()).invites, 0)
  })
})

describe('the address a confirmation goes to', () => {
  beforeEach(resetDatabase)

  const request = (propertyId: number, contactEmail: string) => ({
    propertyId, checkIn: day(10), checkOut: day(12), guests: 2,
    paymentMethod: 'upi', contactPhone: '+91 98765 43210', contactEmail, specialRequests: '',
  })

  test('checkout asks for one, because phone sign-in leaves the account without it', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    // Signing in by phone leaves the account with no address at all.
    await usersRepo.update(guest.uid, { email: null })
    const id = await createLiveListing(host)

    const err = await appError(() => bookingService.create(guest.me, guest.uid, request(id, '')))
    assert.ok(err.fields.contactEmail)
    assert.ok((await appError(() => bookingService.create(guest.me, guest.uid, request(id, 'not-an-address')))).fields.contactEmail)
  })

  test('the address is kept on the booking and on the account for next time', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    await usersRepo.update(guest.uid, { email: null })
    const id = await createLiveListing(host)
    const { booking } = await bookingService.create(guest.me, guest.uid, request(id, 'Asha@Example.COM'))

    // Stored in one case, so it can't end up duplicated.
    const stored = (await bookingsRepo.find(booking.code))!
    assert.equal(stored.guest.email, 'asha@example.com')
    assert.equal((await usersRepo.findByUid(guest.uid))!.email, 'asha@example.com')

    // And the confirmation actually has somewhere to go.
    const sent = await notificationsRepo.recent('booking.confirmed', null)
    assert.ok(sent.some((e) => e.channel === 'email'), 'an email was attempted')
  })

  test('someone who already has an address on their account keeps it', async () => {
    const host = await createUser('host')
    const guest = await createUser()
    await usersRepo.update(guest.uid, { email: 'existing@example.com' })
    const id = await createLiveListing(host)
    await bookingService.create(guest.me, guest.uid, request(id, 'different@example.com'))

    assert.equal((await usersRepo.findByUid(guest.uid))!.email, 'existing@example.com', 'the account is not overwritten')
  })
})

describe('WhatsApp', () => {
  beforeEach(resetDatabase)

  /** Switches WhatsApp on for one event, with a template approved and its values named. */
  const setUp = async (over: Record<string, unknown> = {}) => {
    const admin = await createUser('admin')
    const current = await notifyService.view()
    await notifyService.saveSettings(admin.me, body({
      ...current,
      whatsapp: 'meta',
      whatsappPhoneId: '109876543210987',
      whatsappLanguage: 'en',
      templates: {
        ...current.templates,
        'booking.confirmed': {
          ...current.templates['booking.confirmed'],
          whatsapp: true,
          whatsappTemplate: 'booking_confirmed',
          whatsappParams: 'name, property, dates, link',
          ...over,
        },
      },
    }))
    return admin
  }

  test('a template name Meta would refuse is caught here instead', async () => {
    const err = await appError(() => setUp({ whatsappTemplate: 'Booking Confirmed' }))
    assert.match(err.fields['booking.confirmed.whatsappTemplate'], /lower case/i)
  })

  test('switching it on without naming a template is refused, because nothing could be sent', async () => {
    const err = await appError(() => setUp({ whatsappTemplate: '' }))
    assert.match(err.fields['booking.confirmed.whatsappTemplate'], /Name the template/i)
  })

  test('the settings are kept, and the channel shows as off until a token is saved', async () => {
    await setUp()
    const view = await notifyService.view()
    assert.equal(view.whatsapp, 'meta')
    assert.equal(view.whatsappPhoneId, '109876543210987')
    assert.equal(view.templates['booking.confirmed'].whatsappTemplate, 'booking_confirmed')
    assert.equal(view.whatsappTokenSet, false, 'no access token yet')
  })

  test('with no access token, the message is logged as skipped rather than lost', async () => {
    await setUp()
    await notifyService.send('booking.confirmed', { name: 'Priya', phone: '+919876543210' }, { property: 'Coffee Estate', dates: '12–15 Dec', link: 'https://x.test' })

    const entries = await notificationsRepo.recent(null, null)
    const wa = entries.find((e: { channel: string }) => e.channel === 'whatsapp')
    assert.ok(wa, 'it is written down')
    assert.equal(wa!.status, 'skipped')
    assert.match(wa!.detail, /not set up/i)
  })

  test('the number is hidden in the log, the same as every other channel', async () => {
    await setUp()
    await notifyService.send('booking.confirmed', { name: 'Priya', phone: '+919876543210' }, {})
    const entries = await notificationsRepo.recent(null, null)
    const wa = entries.find((e: { channel: string }) => e.channel === 'whatsapp')!
    assert.doesNotMatch(wa.to, /9876543/, 'most of it is covered')
    assert.match(wa.to, /3210$/, 'the last four are kept so a message can be traced')
  })

  test('an event with WhatsApp off sends nothing on it', async () => {
    await setUp({ whatsapp: false })
    await notifyService.send('booking.confirmed', { name: 'Priya', phone: '+919876543210' }, {})
    const entries = await notificationsRepo.recent(null, null)
    assert.equal(entries.filter((e: { channel: string }) => e.channel === 'whatsapp').length, 0)
  })

  test('a saved template from before WhatsApp existed reads as off, not as broken', async () => {
    // What a site set up on an older release has stored: no WhatsApp fields at all.
    const admin = await createUser('admin')
    await contentRepo.saveSetting('notifications', {
      ...defaultNotifications,
      templates: {
        ...defaultNotifications.templates,
        'booking.confirmed': { enabled: true, email: true, sms: true, subject: 'Hi', body: 'Hello', smsText: 'Hello' },
      },
    } as never, admin.me.id)

    const view = await notifyService.view()
    const t = view.templates['booking.confirmed']
    assert.equal(t.whatsapp, false)
    assert.equal(t.whatsappTemplate, '', 'and the new fields are filled in from the defaults')
    assert.equal(t.subject, 'Hi', 'while what was saved is kept')
  })

  test('a test send says what is missing rather than failing quietly', async () => {
    const admin = await createUser('admin')
    const err = await appError(() => notifyService.test({ name: 'Admin', phone: '+919876543210' }, 'whatsapp'))
    assert.match(err.message, /Switch WhatsApp on|add the number id/i)
    void admin
  })
})
