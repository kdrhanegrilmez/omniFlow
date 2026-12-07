import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { origin, json, params, post, project, authenticatedPage, eventFactory } from '../test-support/fixtures.js'

const localSites = process.env.OMNIFLOW_TEST_LOCAL_SITES === '1'

test('NAC and CaseMarket start automatically, separate browser identities and update heatmaps', {
  skip: !origin || !localSites,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true })
  try {
    for (const [title, site] of [['NAC', 'http://localhost:3000'], ['CaseMarket', 'http://localhost:5173']]) {
      const workspace = await project(title, site)
      const page = await browser.newPage()
      const dashboard = await authenticatedPage(browser)
      await dashboard.goto(origin + '/heatmaps')
      await dashboard.getByRole('combobox', { name: 'Proje', exact: true }).selectOption(workspace.id)
      await dashboard.getByText('İlk etkileşim bekleniyor').waitFor()
      await dashboard.getByRole('img', { name: 'Web sitesi önizlemesi' }).waitFor({ timeout: 20000 })
      await dashboard.waitForFunction(() => {
        const image = document.querySelector('img[alt="Web sitesi önizlemesi"]')
        return image?.complete && image.naturalWidth >= 1000
      })
      assert.equal(await dashboard.getByRole('button', { name: 'Yenile', exact: true }).count(), 0)
      const submitted = []
      const forward = (tab, collection) => tab.route('**/api/track/batch', async route => {
        const { events } = route.request().postDataJSON()
        const result = await fetch(origin + '/api/track/batch', post({
          events: events.map(event => ({ ...event, tracking_key: workspace.tracking_key })),
        }, site))
        if (result.ok) collection.push(...events)
        await route.fulfill({
          status: result.status, body: await result.text(), contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': site },
        })
      })
      const pageViewDelivered = response => response.url().endsWith('/batch') && response.ok() &&
        response.request().postDataJSON().events.some(event => event.event_type === 'page_view')
      await forward(page, submitted)
      const automatic = page.waitForResponse(pageViewDelivered)
      await page.goto(site, { waitUntil: 'domcontentloaded' })
      await automatic
      assert.equal(await page.getByRole('button', { name: 'Yerel analitiğe izin ver' }).count(), 0)
      const firstView = submitted.find(event => event.event_type === 'page_view')
      assert.equal(firstView?.page_path, '/')
      await page.evaluate(() => {
        const target = document.createElement('button')
        target.textContent = 'Heatmap fixture'
        target.style.cssText = 'position:fixed;left:24px;top:120px;z-index:99999;background:white'
        document.body.append(target)
      })
      const delivered = page.waitForResponse(response => response.url().endsWith('/batch') && response.ok())
      await page.getByRole('button', { name: 'Heatmap fixture' }).click({ clickCount: 3 })
      await delivered
      assert.equal(submitted.filter(event => event.event_type === 'click').length, 3)
      assert.equal(submitted.filter(event => event.event_type === 'rage_click').length, 1)
      const dates = params(new Date(Date.now() - 60000), new Date(Date.now() + 60000), { kind: 'click' })
      const layouts = await json(`/api/heatmaps/${workspace.id}/pages?${dates}`)
      assert.equal(layouts[0].events, 3)
      await dashboard.getByRole('img', { name: 'Tıklama ısı haritası' }).waitFor({ timeout: 12000 })
      await dashboard.getByRole('img', { name: 'Web sitesi önizlemesi' }).waitFor({ timeout: 20000 })
      await dashboard.getByTestId('heatmap-events').getByText('3', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Heatmap fixture' }).click()
      await dashboard.getByTestId('heatmap-events').getByText('4', { exact: true }).waitFor({ timeout: 12000 })
      await dashboard.getByRole('link', { name: 'Canlı izleme', exact: true }).click()
      const fixtureVisitor = submitted.find(event => event.event_type === 'click').visitor_id
      const visitor = dashboard.getByRole('combobox', { name: 'Ziyaretçi', exact: true })
      await visitor.selectOption(fixtureVisitor)
      await dashboard.getByRole('img', { name: 'Tıklanan nokta' }).waitFor({ timeout: 18000 })
      if (title === 'NAC') {
        const historical = eventFactory(workspace.tracking_key, new Date(Date.now() + 1000))('click', { page_x: 200, page_y: 350 })
        historical.page_path = '/urunler'
        historical.visitor_id = fixtureVisitor
        await json('/api/track/batch', post({ events: [historical] }, site))
        const stream = dashboard.getByRole('list', { name: 'Ziyaretçi olayları' })
        await stream.getByRole('button', { name: /Tıklandı.*\/urunler/ }).click()
        await dashboard.getByText('Olayın sayfası açılmadığı için site ana sayfası gösteriliyor.').waitFor({ timeout: 20000 })
        await dashboard.getByRole('img', { name: 'İzlenen web sayfası' }).waitFor()
        assert.equal(await dashboard.getByRole('img', { name: 'Tıklanan nokta' }).count(), 0)
        await dashboard.getByRole('link', { name: 'Isı haritaları', exact: true }).click()
        await dashboard.getByRole('combobox', { name: 'Sayfa', exact: true }).selectOption('/urunler')
        await dashboard.getByRole('img', { name: 'Web sitesi ana sayfası' }).waitFor({ timeout: 20000 })
      }
      if (title === 'CaseMarket') {
        await page.locator('button.hero__feature').click()
        await page.waitForURL(/\/products\/[1-9]\d*$/)
        const productPath = new URL(page.url()).pathname
        const stream = dashboard.getByRole('list', { name: 'Ziyaretçi olayları' })
        const landingEvent = stream.getByRole('button', { name: new RegExp(`Sayfa açıldı.*${productPath}`) })
        await landingEvent.waitFor({ timeout: 15000 })
        await landingEvent.click()
        await dashboard.getByRole('img', { name: 'İzlenen web sayfası' }).waitFor({ timeout: 20000 })
        const relatedClick = stream.getByRole('button', { name: new RegExp(`Tıklandı.*→ ${productPath}`) })
        await relatedClick.click()
        await dashboard.getByRole('img', { name: 'Tıklanan nokta' }).waitFor({ timeout: 18000 })
        await dashboard.getByText('Hemen ardından açılan sayfa', { exact: false }).waitFor()
      }
      await dashboard.close()
      await page.close()

      const second = await browser.newPage()
      const secondEvents = []
      await forward(second, secondEvents)
      const secondAutomatic = second.waitForResponse(pageViewDelivered)
      await second.goto(site, { waitUntil: 'domcontentloaded' })
      await secondAutomatic
      const secondView = secondEvents.find(event => event.event_type === 'page_view')
      assert.ok(secondView)
      assert.notEqual(secondView.visitor_id, firstView.visitor_id)
      const reloadDelivery = second.waitForResponse(pageViewDelivered)
      await second.reload({ waitUntil: 'domcontentloaded' })
      await reloadDelivery
      const reloadedView = secondEvents.filter(event => event.event_type === 'page_view').at(-1)
      assert.equal(reloadedView.visitor_id, secondView.visitor_id)
      assert.notEqual(reloadedView.page_view_id, secondView.page_view_id)
      const visitors = await json(`/api/analytics/${workspace.id}/monitoring/visitors?${params(new Date(Date.now() - 120000), new Date(Date.now() + 60000))}`)
      assert.deepEqual(new Set(visitors.map(item => item.id)), new Set([firstView.visitor_id, secondView.visitor_id]))
      await second.close()

      const previewOnly = await browser.newPage()
      await previewOnly.addInitScript(() => { window.__omniflowPreview = true })
      const previewTraffic = []
      await forward(previewOnly, previewTraffic)
      await previewOnly.goto(site)
      await previewOnly.waitForLoadState('networkidle')
      assert.equal(await previewOnly.evaluate(() => Boolean(window.OmniFlow)), false)
      assert.equal(previewTraffic.length, 0)
      await previewOnly.close()
    }
  } finally {
    await browser.close()
  }
})
