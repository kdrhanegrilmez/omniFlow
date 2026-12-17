import { chromium } from 'playwright-core'

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const sensitive = /(?:^|\/)(?:admin|accounts?|checkout|payment|login|register|profile|orders?|reset(?:-password)?|giris|hesap|hesabim|odeme|siparisler|yonetim|destek)(?:\/|$)/i

function targetPage(origin, path) {
  try {
    const decoded = decodeURIComponent(path)
    if (path.length > 2048 || !decoded.startsWith('/') || decoded.startsWith('//') ||
        /[?#\\:\x00-\x1f\x7f]/.test(decoded) || sensitive.test(decoded)) return null
    const url = new URL(path, origin)
    return url.origin === origin && !url.search && !url.hash && !sensitive.test(url.pathname) ? url : null
  } catch {
    return null
  }
}

function dimension(query, key, fallback, min, max) {
  const value = Number(query.get(key) ?? fallback)
  return Number.isInteger(value) && value >= min && value <= max ? value : null
}

function respond(res, status, detail) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ detail }))
}

function resourceRules(value) {
  const rules = new Map()
  for (const rule of (value ?? '').split(',').filter(Boolean)) {
    const [website, resource] = rule.split('|').map(part => part.trim())
    const siteOrigin = new URL(website).origin
    const url = new URL(resource)
    if (!['http:', 'https:'].includes(url.protocol) || url.pathname === '/' || !url.pathname.endsWith('/')) {
      throw new Error('Preview resource rules need a specific HTTP(S) path prefix ending with /')
    }
    const allowed = rules.get(siteOrigin) ?? []
    allowed.push({ origin: url.origin, prefix: url.pathname })
    rules.set(siteOrigin, allowed)
  }
  return rules
}

export function pagePreview(env, api) {
  const origins = new Set((env.OMNIFLOW_PREVIEW_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean))
  const resources = resourceRules(env.OMNIFLOW_PREVIEW_RESOURCES)
  const cache = new Map()
  const pending = new Map()
  let browserPromise

  function browser() {
    browserPromise ??= chromium.launch({
      executablePath: env.OMNIFLOW_CHROME_BIN || '/usr/bin/google-chrome',
      args: ['--disable-background-networking', '--disable-component-update'],
    }).then(instance => {
      instance.on('disconnected', () => { browserPromise = null })
      return instance
    }).catch(error => {
      browserPromise = null
      throw error
    })
    return browserPromise
  }

  async function capture(url, viewport) {
    const instance = await browser()
    const context = await instance.newContext({ viewport, serviceWorkers: 'block', deviceScaleFactor: 1 })
    const timeout = setTimeout(() => { void context.close().catch(() => {}) }, 18000)
    try {
      await context.addInitScript(() => { window.__omniflowPreview = true })
      await context.routeWebSocket('**/*', async socket => { await socket.close() })
      await context.route('**/*', async route => {
        const request = route.request()
        try {
          const target = new URL(request.url())
          const sameSite = target.origin === url.origin
          const resource = !request.isNavigationRequest() &&
            resources.get(url.origin)?.some(rule => rule.origin === target.origin && target.pathname.startsWith(rule.prefix))
          if (request.method() !== 'GET' || (!sameSite && !resource) || sensitive.test(target.pathname)) {
            await route.abort()
            return
          }
          const result = await route.fetch({ maxRedirects: 0, timeout: 6000 })
          if (result.status() >= 300 && result.status() < 400) await route.abort()
          else await route.fulfill({ response: result })
        } catch {
          await route.abort().catch(() => {})
        }
      })
      const page = await context.newPage()
      const result = await page.goto(url.href, { waitUntil: 'load', timeout: 13000 })
      if (!result?.ok()) throw new Error('Page is unavailable')
      // Let the initial render settle while bounding slow network dependencies.
      await page.waitForLoadState('networkidle', { timeout: 2200 }).catch(() => {})
      const height = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0))
      if (height > 16000) throw new Error('Page exceeds capture height')
      return await page.screenshot({ type: 'jpeg', quality: 81, fullPage: true, animations: 'disabled', timeout: 3500 })
    } finally {
      clearTimeout(timeout)
      await context.close().catch(() => {})
    }
  }

  async function middleware(req, res) {
    if (req.method !== 'GET') return respond(res, 405, 'Yöntem desteklenmiyor.')
    const query = new URL(req.url, 'http://localhost').searchParams
    const project = query.get('project') || ''
    const width = dimension(query, 'width', 1280, 240, 2560)
    const height = dimension(query, 'height', 800, 240, 1920)
    if (!uuid.test(project) || !width || !height) return respond(res, 422, 'Sayfa önizleme ölçüleri geçersiz.')
    if (!req.headers.cookie) return respond(res, 401, 'Oturum açmanız gerekiyor.')
    try {
      const access = await fetch(new URL(`/api/projects/${project}`, api), {
        headers: { Cookie: req.headers.cookie }, redirect: 'error', signal: AbortSignal.timeout(4500),
      })
      if (!access.ok) return respond(res, access.status, 'Proje önizlemesine erişilemiyor.')
      const { website_url: origin, preview_enabled: enabled } = await access.json()
      // Projects opt in from their settings; OMNIFLOW_PREVIEW_ORIGINS stays as a server-side override.
      if (!enabled && !origins.has(origin)) {
        return respond(res, 404, 'Bu proje için otomatik sayfa önizlemesi kapalı. Proje ayarlarından açabilirsiniz.')
      }
      const url = targetPage(origin, query.get('path') ?? '/')
      if (!url) return respond(res, 422, 'Bu sayfa otomatik önizlemeye uygun değil.')
      const key = JSON.stringify([url.href, width, height])
      let image = cache.get(key)
      if (!image || image.validUntil < Date.now()) {
        if (!pending.has(key)) {
          if (pending.size >= 2) return respond(res, 503, 'Önizleme hazırlanıyor.')
          pending.set(key, capture(url, { width, height }).finally(() => pending.delete(key)))
        }
        const bytes = await pending.get(key)
        if (bytes.length > 5 * 1024 * 1024) return respond(res, 422, 'Sayfa görüntüsü boyut sınırını aşıyor.')
        if (cache.size >= 12) cache.delete(cache.keys().next().value)
        image = { bytes, validUntil: Date.now() + 45_000 }
        cache.set(key, image)
      }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' })
      res.end(image.bytes)
    } catch {
      respond(res, 502, 'Sayfa önizlemesi yüklenemedi.')
    }
  }

  const configure = server => {
    server.middlewares.use('/api/page-preview', middleware)
    server.httpServer?.once('close', () => {
      void browserPromise?.then(instance => instance.close()).catch(() => {})
    })
  }
  return { name: 'omniflow-page-preview', configureServer: configure, configurePreviewServer: configure }
}
