import { useEffect, useState } from 'react'
import { urlWith } from './api'

export function usePagePreview(projectId, path, width, height) {
  const url = urlWith('/api/page-preview', { project: projectId, path, width, height })
  const homeUrl = urlWith('/api/page-preview', { project: projectId, path: '/', width, height })
  const [state, setState] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    let source
    async function load() {
      let response = await fetch(url, { signal: controller.signal })
      let fallback = false
      if (url !== homeUrl && [404, 422, 502].includes(response.status)) {
        const home = await fetch(homeUrl, { signal: controller.signal })
        if (home.ok) {
          response = home
          fallback = true
        }
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.detail || 'Site önizlemesi kullanılamıyor.')
      }
      const image = await response.blob()
      if (controller.signal.aborted) return
      source = URL.createObjectURL(image)
      setState({ url, source, fallback })
    }
    load().catch(error => {
      if (!controller.signal.aborted) setState({ url, error: error.message })
    })
    return () => {
      controller.abort()
      if (source) URL.revokeObjectURL(source)
    }
  }, [url, homeUrl])
  return state.url === url ? state : { loading: true }
}

export function projectPage(project, path) {
  try {
    if (path.includes(':id')) return null
    const origin = new URL(project.website_url).origin
    const url = new URL(path, origin)
    return url.origin === origin && ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}
