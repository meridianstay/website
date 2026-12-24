import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../app'

/*
 * Who may call this API from a browser on another origin.
 *
 * The API has never answered anyone but its own origin, and the apps that ship with the platform
 * still do not need it to — they are served from it, or proxy to it. This exists for a panel that
 * has moved out to its own address, and the thing worth protecting is the default: a deployment that
 * has not been told about another origin must behave exactly as it did before any of this was here.
 *
 * The other half is that an allowed origin's request carries the session cookie, so being on this
 * list is real access. There is no wildcard, and no rule that lets a near miss through.
 */

const ALLOWED = 'https://admin.bookyourgetaway.in'

const ask = (origin: string | null, path = '/api/site', init: RequestInit = {}) =>
  app.request(path, { ...init, headers: origin ? { Origin: origin, ...init.headers } : init.headers })

afterEach(() => { delete process.env.CORS_ORIGINS })

describe('calling the API from another origin', () => {
  test('a deployment with no list answers as it always has', async () => {
    const res = await ask(ALLOWED)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('access-control-allow-origin'), null,
      'a deployment that was never told about another origin should not be handing out permission')
    assert.equal(res.headers.get('access-control-allow-credentials'), null)
  })

  test('a listed origin is named back, and only itself', async () => {
    process.env.CORS_ORIGINS = ALLOWED
    const res = await ask(ALLOWED)
    assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED)
    assert.notEqual(res.headers.get('access-control-allow-origin'), '*',
      'a wildcard would let any page read a signed-in answer')
    assert.equal(res.headers.get('access-control-allow-credentials'), 'true')
  })

  test('an origin that is not listed is told nothing', async () => {
    process.env.CORS_ORIGINS = ALLOWED
    for (const other of [
      'https://admin.bookyourgetaway.in.evil.test',
      'http://admin.bookyourgetaway.in',
      'https://bookyourgetaway.in',
      'null',
    ]) {
      const res = await ask(other)
      assert.equal(res.headers.get('access-control-allow-origin'), null, `${other} should not be allowed`)
    }
  })

  test('the list may hold several, written with spaces or a trailing slash', async () => {
    process.env.CORS_ORIGINS = ` ${ALLOWED}/ , https://staff.bookyourgetaway.in `
    for (const origin of [ALLOWED, 'https://staff.bookyourgetaway.in']) {
      assert.equal((await ask(origin)).headers.get('access-control-allow-origin'), origin)
    }
  })

  test('the browser’s question before a write is answered', async () => {
    process.env.CORS_ORIGINS = ALLOWED
    const res = await ask(ALLOWED, '/api/admin/settings', {
      method: 'OPTIONS',
      headers: { 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'content-type' },
    })
    assert.ok(res.status < 400, `a preflight should be answered, got ${res.status}`)
    assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED)
    assert.match(res.headers.get('access-control-allow-methods') ?? '', /PATCH/)
    assert.match((res.headers.get('access-control-allow-headers') ?? '').toLowerCase(), /content-type/)
  })

  test('a preflight from somewhere else is not answered', async () => {
    process.env.CORS_ORIGINS = ALLOWED
    const res = await ask('https://evil.test', '/api/admin/settings', {
      method: 'OPTIONS',
      headers: { 'Access-Control-Request-Method': 'PATCH' },
    })
    assert.equal(res.headers.get('access-control-allow-origin'), null)
  })

  test('changing the list takes effect without a restart', async () => {
    process.env.CORS_ORIGINS = 'https://staff.bookyourgetaway.in'
    assert.equal((await ask(ALLOWED)).headers.get('access-control-allow-origin'), null)
    process.env.CORS_ORIGINS = ALLOWED
    assert.equal((await ask(ALLOWED)).headers.get('access-control-allow-origin'), ALLOWED)
  })
})
