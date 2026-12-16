import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { beforeLaunch, defaultLaunchSettings, launchAt, launchWhen, timeLeft, type LaunchSettings } from '@meridian/shared'
import { contentService } from '../services/content'
import { contentRepo } from '../repositories'
import { appError, createUser, resetDatabase } from './helpers'

// The holding page in front of the website before opening day. The rule everything here protects:
// the date opens the website, not a person. Nobody should have to be awake at midnight, and a
// setting nobody can read should never leave the shutter stuck down.

const launch = (over: Partial<LaunchSettings> = {}): LaunchSettings =>
  ({ ...structuredClone(defaultLaunchSettings), ...over })

const at = (iso: string) => new Date(iso)

describe('working out whether the website is open', () => {
  test('held while the opening moment is still ahead', () => {
    assert.equal(beforeLaunch(launch({ date: '2027-01-15', time: '00:00' }), at('2026-12-13T10:00:00+05:30')), true)
  })

  test('opens itself the moment the date passes, with nobody touching the switch', () => {
    const l = launch({ date: '2027-01-15', time: '00:00' })
    assert.equal(beforeLaunch(l, at('2027-01-14T23:59:59+05:30')), true)
    assert.equal(beforeLaunch(l, at('2027-01-15T00:00:00+05:30')), false)
  })

  test('the switch wins over the date, so an early opening needs no new date', () => {
    assert.equal(beforeLaunch(launch({ enabled: false, date: '2099-01-01' }), at('2026-12-13T10:00:00+05:30')), false)
  })

  test('the opening moment is read in IST, not in whatever zone the server is in', () => {
    // 15 January 2027 at midnight IST is the 14th at 18:30 UTC.
    assert.equal(launchAt({ date: '2027-01-15', time: '00:00' }), Date.parse('2027-01-14T18:30:00Z'))
  })

  test('a date nobody can parse reads as open rather than locking the website shut', () => {
    assert.equal(launchAt({ date: 'the fifteenth', time: '00:00' }), 0)
    assert.equal(beforeLaunch(launch({ date: 'the fifteenth' }), at('2026-12-13T10:00:00+05:30')), false)
  })

  test('a missing time is taken as the start of the day', () => {
    assert.equal(launchAt({ date: '2027-01-15', time: '' }), launchAt({ date: '2027-01-15', time: '00:00' }))
  })
})

describe('the clock', () => {
  const open = Date.parse('2027-01-15T00:00:00+05:30')

  test('counts down in days, hours, minutes and seconds', () => {
    const left = timeLeft(open, new Date(open - (((2 * 24 + 3) * 60 + 4) * 60 + 5) * 1000))
    assert.deepEqual(left, { days: 2, hours: 3, minutes: 4, seconds: 5, done: false })
  })

  test('the hours never read more than a day, because the days carry them', () => {
    const left = timeLeft(open, new Date(open - 50 * 3_600_000))
    assert.equal(left.days, 2)
    assert.equal(left.hours, 2)
  })

  test('stops at zero instead of running backwards once the moment passes', () => {
    assert.deepEqual(timeLeft(open, new Date(open + 60_000)), { days: 0, hours: 0, minutes: 0, seconds: 0, done: true })
  })

  test('the moment itself counts as done', () => {
    assert.equal(timeLeft(open, new Date(open)).done, true)
  })

  test('the line under the clock names the day in IST', () => {
    const when = launchWhen({ date: '2027-01-15', time: '00:00' })
    assert.match(when, /Friday/)
    assert.match(when, /15 January 2027/)
  })
})

describe('changing it from the control centre', () => {
  test('an admin can move the opening day', async () => {
    await resetDatabase()
    const admin = await createUser('admin')
    await contentService.saveSetting(admin.me, 'launch', { ...launch(), date: '2027-02-01', time: '09:30' })
    const saved = (await contentRepo.settings()).launch
    assert.equal(saved.date, '2027-02-01')
    assert.equal(saved.time, '09:30')
  })

  test('opening the website early is the switch, and the date is left alone', async () => {
    await resetDatabase()
    const admin = await createUser('admin')
    await contentService.saveSetting(admin.me, 'launch', { ...launch(), enabled: false })
    const saved = (await contentRepo.settings()).launch
    assert.equal(saved.enabled, false)
    assert.equal(saved.date, defaultLaunchSettings.date, 'the date is still there to put the shutter back')
  })

  test('a date the clock cannot read is refused, rather than stranding every visitor', async () => {
    await resetDatabase()
    const admin = await createUser('admin')
    const err = await appError(() => contentService.saveSetting(admin.me, 'launch', { ...launch(), date: 'soon' }))
    assert.equal(err.status, 400)
    assert.ok(err.fields?.date, 'the date is the field at fault')
  })

  test('a nonsense day is caught even though it looks like a date', async () => {
    await resetDatabase()
    const admin = await createUser('admin')
    const err = await appError(() => contentService.saveSetting(admin.me, 'launch', { ...launch(), date: '2027-02-31' }))
    assert.equal(err.status, 400)
  })

  test('an empty headline is refused: the page would have nothing to say', async () => {
    await resetDatabase()
    const admin = await createUser('admin')
    const err = await appError(() => contentService.saveSetting(admin.me, 'launch', { ...launch(), title: '' }))
    assert.equal(err.status, 400)
    assert.ok(err.fields?.title)
  })

  test('with the countdown switched off, a half-finished date is nobody’s problem', async () => {
    await resetDatabase()
    const admin = await createUser('admin')
    await contentService.saveSetting(admin.me, 'launch', { ...launch(), enabled: false, date: '', title: '' })
    assert.equal((await contentRepo.settings()).launch.enabled, false)
  })

  test('the countdown reaches the website, because a visitor has to be told', async () => {
    await resetDatabase()
    const settings = await contentRepo.settings()
    const { publicSettings } = await import('@meridian/shared')
    assert.ok(publicSettings(settings).launch, 'launch is not one of the private sections')
  })
})
