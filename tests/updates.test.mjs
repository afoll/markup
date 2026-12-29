import assert from 'node:assert/strict'
import test from 'node:test'
import { checkForUpdates } from '../electron/main/updates.ts'

const release = { tag_name: 'v1.8.0', draft: false, prerelease: false }
const check = (current, data) => checkForUpdates(current, async () => Response.json(data))

test('checks only the public Markup release endpoint with a bounded, anonymous request', async () => {
  let request
  const result = await checkForUpdates('1.7.2', async (url, init) => {
    request = { url, ...init }
    return Response.json({ ...release, html_url: 'https://example.org/untrusted', body: 'Untrusted notes' })
  })
  assert.equal(request.url, 'https://api.github.com/repos/afoll/markup/releases/latest')
  assert.equal(request.method ?? 'GET', 'GET')
  assert.equal(request.body, undefined)
  assert.equal(request.credentials, 'omit')
  assert.equal(request.redirect, 'error')
  assert.equal(request.cache, 'no-store')
  assert.ok(request.signal instanceof AbortSignal)
  assert.deepEqual(request.headers, { Accept: 'application/vnd.github+json', 'User-Agent': 'Markup-Desktop' })
  assert.deepEqual(result, { status: 'available', latest: '1.8.0' })
})

test('compares all three version components numerically and never offers a downgrade', async () => {
  for (const [installed, published, status] of [
    ['1.7.2', '1.7.10', 'available'],
    ['1.9.12', 'v1.10.0', 'available'],
    ['1.10.1', 'v2.0.0', 'available'],
    ['1.8.0', 'v1.8.0', 'current'],
    ['1.8.0', 'v1.7.2', 'ahead'],
    ['1.10.1', 'v1.10.0', 'ahead'],
    ['2.0.0', '1.99.99', 'ahead'],
  ]) {
    assert.deepEqual(await check(installed, { ...release, tag_name: published }),
      { status, latest: published.replace(/^v/, '') })
  }
})

test('missing, draft, prerelease and malformed release information cannot look current or available', async () => {
  for (const payload of [
    null, {}, { tag_name: 'v1.8.0' }, { ...release, draft: true }, { ...release, prerelease: true },
    ...[undefined, null, 12, 'v1', 'v1.8', '1.8.0-rc.1', 'v1.8.0.zip', 'v01.8.0', 'v9007199254740992.8.0',
      'v1.8.0/other', 'v1.8.0\n'].map(tag_name => ({ ...release, tag_name })),
  ]) {
    assert.deepEqual(await check('1.7.2', payload), { status: 'failed' })
  }
  assert.deepEqual(await check('dev', release), { status: 'failed' })
})

test('offline, invalid JSON and service errors allow a new check', async () => {
  for (const request of [
    async () => { throw new Error('Offline') },
    async () => { throw new DOMException('Timeout', 'TimeoutError') },
    async () => new Response('not JSON'),
    async () => new Response(null, { status: 503 }),
  ]) {
    assert.deepEqual(await checkForUpdates('1.7.2', request), { status: 'failed' })
  }
  for (const status of [403, 429]) {
    const limited = new Response(null, { status, headers: { 'x-ratelimit-remaining': '0' } })
    assert.deepEqual(await checkForUpdates('1.7.2', async () => limited), { status: 'limited' })
  }
  assert.equal((await check('1.7.2', release)).status, 'available')
})
