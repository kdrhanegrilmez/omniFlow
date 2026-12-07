import { useEffect, useState } from 'react'

export async function request(url, options) {
  const response = await fetch(url, { cache: 'no-store', ...options })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const detail = body?.detail
    const error = new Error(typeof detail === 'string' ? detail : (
      Array.isArray(detail) ? 'Gönderilen alanları kontrol edin.' : `İstek başarısız (${response.status})`
    ))
    error.status = response.status
    if (response.status === 401 && !url.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event('omniflow:session-expired'))
    }
    throw error
  }
  return response.json()
}

export function useResource(url, { polling = 0, version = 0, keepDataOnError = false } = {}) {
  const [state, setState] = useState({})
  const [retryCount, setRetryCount] = useState(0)
  const key = JSON.stringify([url, version, retryCount])
  useEffect(() => {
    if (!url) return undefined
    const controller = new AbortController()
    let busy = false
    let timer
    const load = async () => {
      if (busy || (polling && document.hidden)) return
      busy = true
      try {
        const data = await request(url, { signal: controller.signal })
        if (!controller.signal.aborted) setState({ key, data, updated: new Date() })
      } catch (error) {
        if (!controller.signal.aborted) setState(previous => (
          keepDataOnError && previous.key === key && previous.data != null
            ? { ...previous, refreshError: error.message }
            : { key, error: error.message }
        ))
      } finally {
        busy = false
      }
    }
    const visibility = () => {
      clearInterval(timer)
      if (!document.hidden) {
        void load()
        timer = setInterval(load, polling)
      }
    }
    if (polling) {
      visibility()
      document.addEventListener('visibilitychange', visibility)
    } else void load()
    return () => {
      controller.abort()
      clearInterval(timer)
      if (polling) document.removeEventListener('visibilitychange', visibility)
    }
  }, [url, key, polling, keepDataOnError])

  return {
    ...(state.key === key ? state : { pending: Boolean(url) }),
    retry: () => setRetryCount(value => value + 1),
  }
}

export function urlWith(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value != null && value !== ''))
  return query.size ? `${path}?${query}` : path
}

export function analytics(project, report, params) {
  return project ? urlWith(`/api/analytics/${project.id}/${report}`, params) : null
}

export function heatmaps(project, report, params) {
  return project ? urlWith(`/api/heatmaps/${project.id}/${report}`, params) : null
}
