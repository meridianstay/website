import { beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { nightlyRateFor, nightlyRates, periodCovers, quoteStay, type RatePeriod } from '@meridian/shared'
import { bookingService } from '../services/bookings'
import { propertiesRepo } from '../repositories'
import { createLiveListing, createUser, resetDatabase } from './helpers'

// Seasons, festivals and weekends. An owner used to set one price for the whole year, which in a
// market this seasonal left money on both sides of the table.

const period = (over: Partial<RatePeriod> = {}): RatePeriod => ({
  id: 'r1', label: 'Peak', from: '2027-12-20', to: '2028-01-05', pricePerNight: 12000, days: [], ...over,
})

describe('what one night costs', () => {
  test('a night inside a season takes its price; one outside takes the everyday one', () => {
    const p = [period()]
    assert.equal(nightlyRateFor(6000, p, '2027-12-25').price, 12000)
    assert.equal(nightlyRateFor(6000, p, '2027-12-19').price, 6000, 'the day before it starts')
    assert.equal(nightlyRateFor(6000, p, '2028-01-05').price, 12000, 'the last day is inside it')
    assert.equal(nightlyRateFor(6000, p, '2028-01-06').price, 6000, 'the day after it ends')
  })

  test('a season can be written for certain nights of the week only', () => {
    // 2027-12-24 is a Friday, 2027-12-25 a Saturday, 2027-12-26 a Sunday.
    const weekends = [period({ label: 'Weekends', days: [5, 6], pricePerNight: 9000 })]
    assert.equal(nightlyRateFor(6000, weekends, '2027-12-24').price, 9000, 'Friday')
    assert.equal(nightlyRateFor(6000, weekends, '2027-12-25').price, 9000, 'Saturday')
    assert.equal(nightlyRateFor(6000, weekends, '2027-12-26').price, 6000, 'Sunday is an everyday night')
  })

  test('the last season that covers a night wins, so a narrow one can beat a broad one', () => {
    const p = [
      period({ id: 'winter', label: 'Winter', from: '2027-12-01', to: '2028-01-31', pricePerNight: 9000 }),
      period({ id: 'diwali', label: 'Diwali', from: '2027-12-24', to: '2027-12-26', pricePerNight: 18000 }),
    ]
    assert.equal(nightlyRateFor(6000, p, '2027-12-10').price, 9000, 'ordinary winter')
    assert.equal(nightlyRateFor(6000, p, '2027-12-25').price, 18000, 'Diwali, written underneath, wins')
    assert.equal(nightlyRateFor(6000, p, '2027-12-25').label, 'Diwali')
  })

  test('a period covers the dates it says and no others', () => {
    assert.equal(periodCovers(period(), '2027-12-20'), true)
    assert.equal(periodCovers(period(), '2027-12-19'), false)
    assert.equal(periodCovers(period({ days: [1] }), '2027-12-20'), true, 'a Monday')
    assert.equal(periodCovers(period({ days: [1] }), '2027-12-21'), false, 'a Tuesday')
  })
})

describe('quoting a stay across a season', () => {
  test('each night is charged at its own price', () => {
    // Three nights: 23rd and 24th at the everyday rate, the 25th at the festival rate.
    const p = [period({ label: 'Christmas', from: '2027-12-25', to: '2027-12-25', pricePerNight: 15000 })]
    const q = quoteStay(5000, '2027-12-23', '2027-12-26', 2, p)
    assert.equal(q.nights, 3)
    assert.equal(q.baseAmount, 5000 + 5000 + 15000)
    assert.deepEqual(q.nightly.map((n) => n.price), [5000, 5000, 15000])
    assert.equal(q.nightly[2].label, 'Christmas', 'so the guest can be told why')
  })

  test('the nightly figure quoted is the average across the stay, not the cheapest night', () => {
    const p = [period({ from: '2027-12-25', to: '2027-12-25', pricePerNight: 15000 })]
    const q = quoteStay(5000, '2027-12-23', '2027-12-26', 2, p)
    assert.equal(q.pricePerNight, Math.round(25000 / 3))
  })

  test('with no seasons set, nothing about the price changes', () => {
    const plain = quoteStay(5000, '2027-12-23', '2027-12-26', 2)
    const withNone = quoteStay(5000, '2027-12-23', '2027-12-26', 2, [])
    assert.deepEqual({ ...plain, nightly: [] }, { ...withNone, nightly: [] })
    assert.equal(plain.baseAmount, 15000)
    assert.deepEqual(plain.nightly, [], 'and no per-night breakdown is invented')
  })

  test('extra guests are charged on what the nights actually cost', () => {
    const p = [period({ from: '2027-12-25', to: '2027-12-25', pricePerNight: 15000 })]
    const q = quoteStay(5000, '2027-12-23', '2027-12-26', 4, p)
    // Two extra guests at 15% of the real base, not of three cheap nights.
    assert.equal(q.extraGuestAmount, Math.round(25000 * 2 * 0.15))
  })

  test('every night listed, in order, one per night of the stay', () => {
    const nights = nightlyRates(5000, [period()], '2027-12-19', '2027-12-22')
    assert.deepEqual(nights.map((n) => n.date), ['2027-12-19', '2027-12-20', '2027-12-21'])
    assert.deepEqual(nights.map((n) => n.price), [5000, 12000, 12000])
  })
})

describe('what a guest is actually charged', () => {
  beforeEach(resetDatabase)

  test('the booking is priced from the owner’s seasons, not the everyday rate', async () => {
    const host = await createUser('host')
    const guest = await createUser('guest')
    const id = await createLiveListing(host, { price: 5000 })
    await propertiesRepo.ref(id).update({
      ratePeriods: [period({ label: 'Festival', from: '2027-12-25', to: '2027-12-27', pricePerNight: 15000 })],
    })

    const { booking } = await bookingService.create(guest.me, guest.uid, {
      propertyId: id, checkIn: '2027-12-25', checkOut: '2027-12-27', guests: 2,
      paymentMethod: 'upi', contactPhone: '+91 98765 43210', contactEmail: 'g@example.com', specialRequests: '',
    })

    // Two festival nights at ₹15,000, not two everyday nights at ₹5,000.
    assert.equal(booking.baseAmount, 30000)
    assert.equal(booking.pricePerNight, 15000)
  })

  test('a stay with no seasons is charged exactly as it always was', async () => {
    const host = await createUser('host')
    const guest = await createUser('guest')
    const id = await createLiveListing(host, { price: 5000 })
    const { booking } = await bookingService.create(guest.me, guest.uid, {
      propertyId: id, checkIn: '2027-12-25', checkOut: '2027-12-27', guests: 2,
      paymentMethod: 'upi', contactPhone: '+91 98765 43210', contactEmail: 'g@example.com', specialRequests: '',
    })
    assert.equal(booking.baseAmount, 10000)
  })
})
