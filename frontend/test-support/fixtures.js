import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before } from 'node:test'

const origin = process.env.OMNIFLOW_TEST_ORIGIN
const settings = { skip: !origin && 'Set OMNIFLOW_TEST_ORIGIN to a dashboard backed by a disposable database' }
const dims = { viewport_width: 900, viewport_height: 720, page_width: 900, page_height: 1200 }
const path = '/fixture'
const adminPassword = 'Isolated-account-fixture-2026!'
let adminCookie
const params = (from, to, extra = {}) => new URLSearchParams({
  from: from.toISOString(), to: to.toISOString(), timezone: 'UTC', ...extra,
})

async function json(route, options, expected = 200) {
  const headers = new Headers(options?.headers)
  if (adminCookie && !headers.has('Cookie')) headers.set('Cookie', adminCookie)
  const response = await fetch(origin + route, { ...options, headers })
  const body = await response.json()
  assert.equal(response.status, expected, `${route}: ${JSON.stringify(body)}`)
  return body
}

async function authenticate(route, values, options = {}) {
  const response = await fetch(origin + '/api/auth/' + route, { ...post(values), ...options })
  if (route === 'setup' && response.status === 409) return authenticate('login', { username: 'admin', password: adminPassword })
  assert.ok(response.ok, `${route} failed: ${response.status}`)
  const cookie = response.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=strict/i)
  return cookie.split(';', 1)[0]
}

before(async () => {
  if (!origin) return
  const setup = await json('/api/auth/setup')
  adminCookie = setup.required
    ? await authenticate('setup', { code: process.env.OMNIFLOW_TEST_SETUP_CODE, password: adminPassword })
    : await authenticate('login', { username: 'admin', password: adminPassword })
})

async function authenticatedPage(browser, options) {
  const page = await browser.newPage(options)
  const [name, value] = adminCookie.split('=')
  await page.context().addCookies([{ name, value, domain: new URL(origin).hostname, path: '/api' }])
  return page
}

function post(body, site = origin) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: site }, body: JSON.stringify(body) }
}

function project(name, site = origin) {
  return json('/api/projects', post({
    name: `Test ${name} ${randomUUID().slice(0, 8)}`, website_url: site,
  }), 201)
}

function eventFactory(trackingKey, stamp) {
  const identity = {
    tracking_key: trackingKey, visitor_id: randomUUID(), session_id: randomUUID(),
    page_view_id: randomUUID(), page_path: path, occurred_at: stamp.toISOString(),
  }
  return (event_type, fields = {}) => ({
    ...identity, event_id: randomUUID(), event_type, event_data: { ...dims, ...fields },
  })
}

export { origin, settings, dims, path, adminPassword, adminCookie, params, json, authenticate, authenticatedPage, post, project, eventFactory }
