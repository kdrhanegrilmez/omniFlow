import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

import { origin, settings, dims, path, adminPassword, adminCookie, params, json, authenticate, authenticatedPage, post, project, eventFactory } from '../test-support/fixtures.js'

async function independentSite(name) {
  let key
  const server = createServer((_request, response) => {
    const configuration = { trackingKey: key, endpoint: origin + '/api/track/events', consentGranted: true }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(`<!doctype html><title>${name}</title><h1>${name}</h1>
      <p><a href="/details">Read details</a></p>
      <script src="${origin}/omniflow.js"></script>
      <script>OmniFlow.start(${JSON.stringify(configuration)})</script>`)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    configure: value => { key = value },
    close: () => new Promise(resolve => server.close(resolve)),
  }
}

test('New independent sites onboard through project settings and report real browser activity', settings, async () => {
  const sites = await Promise.all([independentSite('Studio'), independentSite('Library')])
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome' })
  const projects = []
  const preflight = site => fetch(origin + '/api/track/batch', { method: 'OPTIONS', headers: {
    Origin: site, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type',
  } })
  const delivery = (page, type) => page.waitForResponse(response => response.ok() &&
    response.url().endsWith('/api/track/batch') && response.request().method() === 'POST' &&
    response.request().postDataJSON().events.some(event => event.event_type === type))
  try {
    for (const [index, site] of sites.entries()) {
      const denied = await preflight(site.url)
      assert.equal(denied.status, 403)
      assert.equal(denied.headers.get('access-control-allow-origin'), null)
      const siteProject = await project(`Independent ${index + 1}`, site.url)
      projects.push(siteProject)
      site.configure(siteProject.tracking_key)
      const allowed = await preflight(site.url)
      assert.equal(allowed.status, 200)
      assert.equal(allowed.headers.get('access-control-allow-origin'), site.url)
      for (let visitor = 0; visitor < 2; visitor += 1) {
        const page = await browser.newPage()
        const visit = delivery(page, 'page_view')
        await page.goto(site.url)
        await visit
        if (visitor === 0) {
          const nextPage = delivery(page, 'page_view')
          await page.getByRole('link', { name: 'Read details' }).click()
          await nextPage
        }
        await page.close()
      }
      const dates = params(new Date(Date.now() - 300000), new Date(Date.now() + 60000))
      const overview = await json(`/api/analytics/${siteProject.id}/overview?${dates}`)
      assert.equal(overview.metrics.visitors, 2)
      assert.equal(overview.metrics.clicks, 1)
      const layouts = await json(`/api/heatmaps/${siteProject.id}/pages?${dates}&kind=click`)
      assert.equal(layouts[0].path, '/')
      assert.equal(layouts[0].events, 1)
      const issue = eventFactory(siteProject.tracking_key, new Date())('page_view')
      await json('/api/track/batch', post({ events: [issue] }, sites[1 - index].url), 403)
      await json(`/api/projects/${siteProject.id}`, { ...post({ is_active: false }), method: 'PATCH' })
      assert.equal((await preflight(site.url)).status, 403)
      await json('/api/track/batch', post({ events: [issue] }, site.url), 403)
    }
  } finally {
    await browser.close()
    await Promise.all(projects.map(item => json(`/api/projects/${item.id}`, { ...post({ is_active: false }), method: 'PATCH' })))
    await Promise.all(sites.map(site => site.close()))
  }
})

test('PostgreSQL tracking, retries, project isolation, reporting and heatmaps', settings, async () => {
  const [first, second] = await Promise.all([project('API A'), project('API B')])
  const now = new Date()
  const timestamp = new Date(now - 10000)
  const create = eventFactory(first.tracking_key, timestamp)
  const page = create('page_view')
  const click = create('click', { page_x: 180, page_y: 600 })
  const mouse = create('mouse_move', { page_x: 200, page_y: 600 })
  const rage = create('rage_click', { page_x: 180, page_y: 600, click_count: 3, window_ms: 500 })
  const scroll = create('scroll', { scroll_y: 180, max_scroll_percent: 75 })
  const engagement = create('engagement', { active_duration_ms: 2200, max_scroll_percent: 75 })
  const batch = '/api/track/batch'
  const preflight = { method: 'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'Content-Type',
  } }
  assert.equal((await fetch(origin + batch, preflight)).headers.get('access-control-allow-origin'), origin)
  assert.equal((await fetch(origin + '/api/projects', preflight)).headers.get('access-control-allow-origin'), null)
  assert.equal((await json('/api/track/events', post(page))).status, 'accepted')
  assert.equal((await json('/api/track/events', post(page))).status, 'duplicate')
  await json(batch, post({ events: [click] }, 'https://unregistered.example'), 403)
  await json(batch, post({ events: [{ ...click, tracking_key: randomUUID() }] }), 403)
  await json(batch, post({ events: [{ ...click, tracking_key: second.tracking_key }] }), 409)
  await json(batch, post({ events: [click, { ...page, event_type: 'scroll', event_data: scroll.event_data }] }), 409)
  assert.equal((await json(batch, post({ events: [page, click, mouse, rage, scroll, engagement] }))).accepted, 5)
  assert.equal((await json(batch, post({ events: [page, click, mouse, rage, scroll, engagement] }))).duplicate, 6)
  await json(batch, post({ events: [{ ...page, event_id: randomUUID(), occurred_at: new Date(now - 8 * 86400000).toISOString() }] }), 422)
  await json(batch, post({ events: [{ ...page, page_path: '/bad?value=1' }] }), 422)
  await json(batch, post({ events: [], pad: 'X'.repeat(131072) }), 413)

  const query = params(new Date(now - 86400000), new Date(+now + 60000), { page_path: path, device: 'tablet' })
  const overview = await json(`/api/analytics/${first.id}/overview?${query}`)
  assert.deepEqual(overview.metrics, {
    visitors: 1, sessions: 1, page_views: 1, clicks: 1, rage_clicks: 1, avg_active_duration_ms: 2200,
  })
  assert.equal(overview.changes.visitors, null)
  assert.equal((await json(`/api/analytics/${second.id}/overview?${query}`)).metrics.visitors, 0)
  assert.equal((await json(`/api/analytics/${first.id}/events?${query}&event_type=click`)).total, 1)
  assert.equal((await json(`/api/analytics/${first.id}/behavior?${query}`)).affected_sessions, 1)
  assert.equal((await json(`/api/analytics/${first.id}/realtime`)).users, 1)
  await json(`/api/analytics/${first.id}/overview?${query}&unknown=value`, {}, 422)
  await json(`/api/analytics/${randomUUID()}/overview?${query}`, {}, 404)
  const daylightSavings = new URLSearchParams({
    from: '2024-03-30T00:00:00+01:00', to: '2024-04-01T00:00:00+02:00', timezone: 'Europe/Berlin',
  })
  const noActivity = await json(`/api/analytics/${first.id}/overview?${daylightSavings}`)
  assert.deepEqual(noActivity.series.map(day => day.date), ['2024-03-30', '2024-03-31'])
  assert.deepEqual(noActivity.previous_series.map(day => day.date), ['2024-03-28', '2024-03-29'])

  for (const kind of ['click', 'mouse', 'rage', 'scroll']) {
    const heatQuery = params(new Date(now - 86400000), new Date(+now + 60000), { kind, page_path: path, ...dims })
    const heat = await json(`/api/heatmaps/${first.id}/data?${heatQuery}`)
    assert.equal(heat.samples.page_views, 1)
    if (kind === 'scroll') {
      assert.equal(heat.curve.find(point => point.depth === 70).percent, 100)
      assert.equal(heat.curve.find(point => point.depth === 80).percent, 0)
    } else {
      assert.equal(heat.points.length, 1)
      assert.ok(Math.abs(heat.points[0].x - (kind === 'mouse' ? 200 : 180) / 900) <= .01)
      assert.ok(Math.abs(heat.points[0].y - .5) - .01 < 1e-8)
    }
    assert.equal((await json(`/api/heatmaps/${second.id}/data?${heatQuery}`)).samples.events, 0)
  }
  const parallel = eventFactory(first.tracking_key, timestamp)('click', { page_x: 20, page_y: 20 })
  const concurrent = await Promise.all([
    json(batch, post({ events: [parallel] })), json(batch, post({ events: [parallel] })),
  ])
  assert.deepEqual(concurrent.map(result => result.accepted).sort(), [0, 1])
  await json(`/api/projects/${second.id}`, { ...post({ is_active: false }), method: 'PATCH' })
  await json(batch, post({ events: [eventFactory(second.tracking_key, timestamp)('page_view')] }), 403)
})

test('PostgreSQL acquisition, landing, engagement, ordered funnels, journeys and CSV', settings, async () => {
  const site = await project('Reports')
  const now = Date.now()
  const timestamp = new Date(now - 30000)
  const create = eventFactory(site.tracking_key, timestamp)
  const landing = create('page_view', {
    referrer_origin: 'https://www.google.com', utm_source: 'test_newsletter', utm_medium: 'email', utm_campaign: 'demo',
  })
  const second = create('page_view')
  second.page_view_id = randomUUID()
  second.page_path = '/basket'
  second.occurred_at = new Date(now - 26000).toISOString()
  const conversion = (goal, milliseconds, view = second) => ({
    ...view, event_id: randomUUID(), event_type: 'conversion',
    occurred_at: new Date(now - milliseconds).toISOString(), event_data: { ...dims, goal_name: goal },
  })
  const invalidOrder = eventFactory(site.tracking_key, timestamp)
  const early = invalidOrder('conversion', { goal_name: 'add_to_cart' })
  const later = { ...invalidOrder('conversion', { goal_name: 'view_product' }), occurred_at: new Date(now - 25000).toISOString() }
  const batch = '/api/track/batch'
  const events = [
    landing, second, conversion('view_product', 29000, landing), conversion('add_to_cart', 24000),
    conversion('add_to_cart', 23000), conversion('begin_checkout', 22000), early, later,
    create('scroll', { scroll_y: 240, max_scroll_percent: 80 }),
    create('engagement', { active_duration_ms: 1700, max_scroll_percent: 80 }),
    create('engagement', { active_duration_ms: 1100, max_scroll_percent: 80 }),
  ]
  await json(batch, post({ events: [{ ...landing, event_data: { ...dims, referrer_origin: 'https://example.com/private' } }] }), 422)
  assert.equal((await json(batch, post({ events }))).accepted, events.length)
  const query = params(new Date(now - 60000), new Date(now))
  const report = `/api/analytics/${site.id}`
  const acquisition = await json(`${report}/acquisition?${query}`)
  const campaign = acquisition.find(row => row.campaign === 'demo')
  assert.deepEqual(campaign, {
    source: 'test_newsletter', medium: 'email', campaign: 'demo', sessions: 1, converted_sessions: 1, conversion_rate: 1,
  })
  assert.equal((await json(`${report}/landing-pages?${query}`)).find(row => row.path === path).sessions, 1)
  assert.deepEqual(await json(`${report}/engagement?${query}`), {
    avg_active_duration_ms: 1700, active_samples: 1, avg_scroll_percent: 80, scroll_samples: 1,
  })
  assert.deepEqual(await json(`${report}/journeys?${query}`), [{
    source: path, destination: '/basket', transitions: 1, sessions: 1,
  }])
  const funnel = await json(`${report}/funnels?${query}`)
  assert.deepEqual(funnel.map(row => row.sessions), [2, 1, 1, 0])
  assert.deepEqual(funnel.map(row => row.drop_off), [null, 1, 0, 1])
  const csv = await fetch(`${origin}${report}/export?${query}&event_type=conversion&page_path=%2Fbasket&limit=2`, { headers: { Cookie: adminCookie } })
  assert.equal(csv.status, 200)
  assert.match(csv.headers.get('content-type'), /^text\/csv/)
  const records = (await csv.text()).trim().split('\r\n')
  assert.equal(records.length, 3)
  assert.ok(records.slice(1).every(record => record.includes(',conversion,/basket,')))
})

test('Monitoring identifies visitors and correlates clicks with observed page transitions', settings, async () => {
  const [site, separate] = await Promise.all([project('Monitoring'), project('Other workspace')])
  const now = Date.now()
  const click = eventFactory(site.tracking_key, new Date(now - 4000))('click', {
    page_x: 225, page_y: 360, target_path: '/products/2',
  })
  const next = {
    ...click, event_id: randomUUID(), event_type: 'page_view', page_view_id: randomUUID(),
    page_path: '/products/2', occurred_at: new Date(now - 3000).toISOString(), event_data: dims,
  }
  const otherVisitor = eventFactory(site.tracking_key, new Date(now - 2000))('page_view')
  await json('/api/track/batch', post({ events: [click, next, otherVisitor] }))
  const query = params(new Date(now - 60000), new Date(now + 60000))
  const api = `/api/analytics/${site.id}/monitoring`
  const matches = await json(`${api}/visitors?${query}&search=${click.visitor_id.slice(0, 8)}`)
  assert.deepEqual(matches.map(visitor => [visitor.id, visitor.clicks]), [[click.visitor_id, 1]])
  const activity = await json(`${api}?${query}&visitor_id=${click.visitor_id}`)
  assert.deepEqual(activity.map(event => event.path), ['/products/2', path])
  assert.equal(activity[1].next_path, '/products/2')
  assert.equal(activity[1].target_path, '/products/2')
  assert.equal(activity[1].page_x, 225)
  assert.equal(activity[1].page_y, 360)
  assert.deepEqual(await json(`/api/analytics/${separate.id}/monitoring?${query}&visitor_id=${click.visitor_id}`), [])
})

test('Chromium consent, trusted events, SPA, heatmap overlay and project switch', settings, async () => {
  const workspace = await project('Browser A')
  const empty = await project('Browser B')
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true })
  try {
    const page = await authenticatedPage(browser, { viewport: { width: 1000, height: 740 } })
    const errors = []
    const traffic = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => {
      if (request.url().includes('/api/track/')) traffic.push(request.postDataJSON())
    })
    await page.goto(`${origin}/demo.html`)
    await page.locator('#demo-project').selectOption(workspace.tracking_key)
    const target = page.getByRole('button', { name: 'Test click target' })
    await target.click()
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('omniflow:')).length), 0)
    assert.equal(traffic.length, 0)
    const snapshot = await page.screenshot({ fullPage: true })
    await page.getByRole('button', { name: 'Enable tracking' }).click()
    await target.click({ clickCount: 5 })
    await page.mouse.move(900, 600)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await delay(350)
    await page.getByRole('button', { name: 'Change report route' }).click()
    assert.equal(new URL(page.url()).pathname, '/demo/details')
    await page.goBack()
    assert.equal(new URL(page.url()).pathname, '/demo.html')

    const query = params(new Date(Date.now() - 86400000), new Date(Date.now() + 60000))
    const report = `/api/analytics/${workspace.id}`
    const waitForEvents = async () => {
      for (let retry = 0; retry < 16; retry += 1) {
        const { totals } = await json(`${report}/events?${query}`)
        const counts = Object.fromEntries(totals.map(item => [item.type, item.count]))
        if (counts.page_view >= 3 && counts.rage_click === 1 && counts.mouse_move > 0 && counts.scroll > 0) return counts
        await delay(250)
      }
      assert.fail('Expected browser activity did not reach PostgreSQL')
    }
    const events = await waitForEvents()
    assert.ok(events.click >= 5)
    const disclosed = traffic.flatMap(body => body.events ?? [body])
    assert.ok(disclosed.every(event => !event.page_path.includes('?') && !event.page_path.includes('#')))
    await page.getByRole('button', { name: 'Stop tracking' }).click()
    const previousTraffic = traffic.length
    await target.click({ clickCount: 3 })
    await delay(2100)
    assert.equal(traffic.length, previousTraffic)

    await page.goto(origin)
    await page.getByRole('combobox', { name: 'Proje', exact: true }).selectOption(workspace.id)
    await page.getByRole('heading', { name: 'Trafik özeti' }).waitFor()
    assert.equal(await page.getByRole('button', { name: /^Ziyaretçiler/ }).locator('strong').textContent(), '1')
    if (process.env.OMNIFLOW_TEST_SCREENSHOT) await page.screenshot({ path: process.env.OMNIFLOW_TEST_SCREENSHOT, fullPage: true })
    await page.getByRole('link', { name: 'Isı haritaları', exact: true }).click()
    await page.getByRole('combobox', { name: 'Sayfa', exact: true }).selectOption('/demo.html')
    await page.getByRole('img', { name: 'Tıklama ısı haritası', exact: true }).waitFor()
    await page.locator('input[type=file]').setInputFiles({
      name: 'demo-full-page.png', mimeType: 'image/png', buffer: snapshot,
    })
    await page.getByRole('img', { name: 'Seçilen tam sayfa ekran görüntüsü' }).waitFor()
    for (const tab of ['Fare', 'Kaydırma', 'Öfkeli tıklama']) {
      await page.getByRole('button', { name: tab, exact: true }).click()
      await page.getByRole('img', { name: `${tab} ısı haritası` }).waitFor()
    }
    await page.getByRole('combobox', { name: 'Proje', exact: true }).selectOption(empty.id)
    await page.getByText('İlk etkileşim bekleniyor').waitFor()
    await page.getByRole('link', { name: 'Genel bakış', exact: true }).click()
    await page.getByText('Bu aralıkta etkinlik yok').waitFor()
    await page.setViewportSize({ width: 390, height: 800 })
    await page.getByRole('button', { name: 'Menüyü aç' }).click()
    await page.getByRole('link', { name: 'Trafik kaynakları', exact: true }).click()
    await page.getByRole('heading', { name: 'Kaynağa göre oturumlar' }).waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

test('Chromium SDK retries IDs, renews idle sessions and excludes input and sensitive routes', settings, async () => {
  const workspace = await project('SDK')
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true })
  try {
    const page = await authenticatedPage(browser)
    const payloads = []
    await page.route('**/api/track/batch', async route => {
      const { events } = route.request().postDataJSON()
      payloads.push(events)
      await route.fulfill({ status: payloads.length === 1 ? 503 : 200, json: { accepted: events.length } })
    })
    await page.clock.install({ time: new Date() })
    await page.goto(`${origin}/demo.html?utm_campaign=demo&utm_source=test%40example.com#ignored`)
    await page.locator('#demo-project').selectOption(workspace.tracking_key)
    await page.evaluate(key => {
      localStorage.setItem(`omniflow:${key}:visitor`, 'broken')
      sessionStorage.setItem(`omniflow:${key}:session`, '{')
    }, workspace.tracking_key)
    await page.getByRole('button', { name: 'Enable tracking' }).click()
    await page.evaluate(() => window.OmniFlow.trackPage())

    const rejected = page.waitForResponse(response => response.url().endsWith('/batch') && response.status() === 503)
    await page.clock.runFor(2100)
    await rejected
    const accepted = page.waitForResponse(response => response.url().endsWith('/batch') && response.ok())
    await page.clock.runFor(3000)
    await accepted
    assert.deepEqual(payloads[0], payloads[1])
    const first = payloads[1].find(event => event.event_type === 'page_view')
    assert.equal(payloads[1].filter(event => event.event_type === 'page_view').length, 1)
    assert.equal(first.page_path, '/demo.html')
    assert.equal(first.event_data.utm_campaign, 'demo')
    assert.equal(first.event_data.utm_source, undefined)
    assert.match(first.visitor_id, /^[0-9a-f-]{36}$/)

    await page.evaluate(() => {
      history.pushState({}, '', '/checkout')
    })
    const target = page.getByRole('button', { name: 'Test click target' })
    await target.click({ clickCount: 3 })
    await page.clock.setSystemTime(Date.now() + 31 * 60000)
    await page.evaluate(() => {
      history.pushState({}, '', '/demo.html')
      const input = document.createElement('input')
      input.setAttribute('aria-label', 'Test private field')
      document.querySelector('.demo-target').appendChild(input)
    })
    await page.getByRole('textbox', { name: 'Test private field' }).click()
    await page.getByRole('textbox', { name: 'Test private field' }).fill('Private fixture text')
    await target.click()
    await page.clock.runFor(2500)
    const events = payloads.slice(2).flat()
    const renewed = events.find(event => event.event_type === 'page_view')
    assert.ok(renewed)
    assert.notEqual(renewed.session_id, first.session_id)
    assert.equal(renewed.visitor_id, first.visitor_id)
    assert.ok(events.every(event => event.page_path === '/demo.html'))
    assert.equal(events.filter(event => event.event_type === 'click').length, 1)
    assert.equal(events.filter(event => event.event_type === 'rage_click').length, 0)
    assert.ok(!JSON.stringify(events).includes('Private fixture text'))
  } finally {
    await browser.close()
  }
})

test('Admin assigns owners, database enforces tenant boundaries and session revocation', settings, async () => {
  const [first, second] = await Promise.all([project('Tenant A'), project('Tenant B')])
  const username = `owner.${randomUUID().slice(0, 8)}`
  const temporary = 'Temporary-owner-2026!'
  const changed = 'Changed-owner-2026!'
  const owner = await json('/api/accounts', post({ username, password: temporary, project_ids: [first.id] }), 201)
  assert.equal(owner.role, 'owner')
  assert.equal(owner.must_change_password, true)
  assert.equal('password_hash' in owner, false)
  assert.ok((await json('/api/projects')).some(project => project.id === second.id))
  await json('/api/projects', { headers: { Cookie: '' } }, 401)
  const tempCookie = await authenticate('login', { username, password: temporary })
  await json('/api/projects', { headers: { Cookie: tempCookie } }, 403)
  const passwordRequest = post({ current_password: temporary, password: changed })
  const cookie = await authenticate('password', {}, {
    ...passwordRequest, headers: { ...passwordRequest.headers, Cookie: tempCookie },
  })
  const ownerGet = { headers: { Cookie: cookie } }
  const ownerPost = (body, method = 'POST') => {
    const request = post(body)
    return { ...request, method, headers: { ...request.headers, Cookie: cookie } }
  }
  await json('/api/auth/me', { headers: { Cookie: tempCookie } }, 401)
  assert.deepEqual((await json('/api/projects', ownerGet)).map(project => project.id), [first.id])
  await json('/api/accounts', ownerGet, 403)
  await json('/api/projects', ownerPost({ name: 'Unauthorized', website_url: origin }), 403)
  await json(`/api/projects/${second.id}`, ownerGet, 404)
  await json(`/api/projects/${second.id}`, ownerPost({ name: 'Unauthorized' }, 'PATCH'), 404)
  await json(`/api/projects/${first.id}`, ownerPost({ name: first.name }, 'PATCH'))
  const query = params(new Date(Date.now() - 86400000), new Date())
  await json(`/api/analytics/${second.id}/overview?${query}`, ownerGet, 404)
  await json(`/api/heatmaps/${second.id}/pages?${query}`, ownerGet, 404)
  await json(`/api/analytics/${second.id}/monitoring?${query}`, ownerGet, 404)
  await json(`/api/analytics/${second.id}/monitoring/visitors?${query}`, ownerGet, 404)
  await json(`/api/page-preview?project=${second.id}`, ownerGet, 404)
  await json(`/api/analytics/${second.id}/export?${query}`, ownerGet, 404)
  const crossOrigin = post({ project_ids: [second.id] }, 'https://unregistered.example')
  await json(`/api/accounts/${owner.id}`, { ...crossOrigin, method: 'PATCH' }, 403)
  await json(`/api/accounts/${owner.id}`, { ...post({ project_ids: [second.id] }), method: 'PATCH' })
  assert.deepEqual((await json('/api/projects', ownerGet)).map(project => project.id), [second.id])
  await json(`/api/accounts/${owner.id}`, { ...post({ is_active: false }), method: 'PATCH' })
  await json('/api/auth/me', ownerGet, 401)
  await json('/api/auth/login', post({ username, password: changed }), 401)
})

test('Chromium admin login and owner creation', settings, async () => {
  const workspace = await project('Account UI')
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true })
  try {
    const page = await browser.newPage()
    await page.goto(origin)
    await page.getByLabel('Kullanıcı adı').fill('admin')
    await page.getByLabel('Parola', { exact: true }).fill(adminPassword)
    await page.getByRole('button', { name: 'Oturum aç' }).click()
    await page.getByRole('link', { name: 'Kullanıcılar', exact: true }).click()
    const username = `owner-ui-${randomUUID().slice(0, 8)}`
    await page.getByLabel('Kullanıcı adı').fill(username)
    await page.getByLabel('Geçici parola', { exact: true }).fill('Isolated-owner-initial-2026!')
    await page.getByRole('checkbox', { name: workspace.name, exact: true }).check()
    await page.getByRole('button', { name: 'Hesap oluştur' }).click()
    await page.getByText(`${username} hesabı kaydedildi.`).waitFor()
    await page.getByRole('button', { name: 'Oturumu kapat', exact: true }).click()
    await page.getByRole('button', { name: 'Oturum aç' }).waitFor()
  } finally {
    await browser.close()
  }
})
