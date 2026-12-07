import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { pagePreview } from './page-preview.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const sdk = new URL('../tracker/src/tracker.js', import.meta.url)

function trackerAsset() {
  const rewriteDemo = (request, _response, next) => {
    if (request.url.split('?')[0] === '/demo/details') request.url = '/demo.html'
    next()
  }
  return {
    name: 'omniflow-tracker',
    configureServer(server) {
      server.middlewares.use(rewriteDemo)
      server.middlewares.use('/omniflow.js', async (request, response, next) => {
        if (!['GET', 'HEAD'].includes(request.method)) return next()
        try {
          const source = await readFile(sdk)
          response.setHeader('Content-Type', 'application/javascript; charset=utf-8')
          response.end(request.method === 'HEAD' ? undefined : source)
        } catch (error) {
          next(error)
        }
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewriteDemo)
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'omniflow.js', source: await readFile(sdk) })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, 'OMNIFLOW_')
  const api = {
    target: env.OMNIFLOW_API_URL || 'http://127.0.0.1:8001',
  }
  const proxy = { '/api': api }
  return {
    plugins: [react(), tailwindcss(), trackerAsset(), pagePreview(env, api.target)],
    server: { host: '127.0.0.1', port: 5174, strictPort: true, proxy, cors: false },
    preview: { host: '127.0.0.1', port: 5174, strictPort: true, proxy, cors: false },
    build: {
      target: 'esnext',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/recharts/') || /\/node_modules\/(?:victory-vendor|d3-[^/]+)\//.test(id)) {
              return 'charts'
            }
          },
        },
        input: {
          dashboard: fileURLToPath(new URL('./index.html', import.meta.url)),
          demo: fileURLToPath(new URL('./demo.html', import.meta.url)),
        },
      },
    },
  }
})
