import './index.css'
import { request } from './api'

const projectSelect = document.querySelector('#demo-project')
const status = document.querySelector('#demo-status')
const start = document.querySelector('#start')
const stop = document.querySelector('#stop')
const controls = document.querySelector('#demo-controls')
let count = 0

const sdk = document.createElement('script')
sdk.src = '/omniflow.js'
const ready = new Promise((resolve, reject) => {
  sdk.onload = resolve
  sdk.onerror = () => reject(new Error('Tracking SDK could not be loaded'))
})
document.head.append(sdk)

try {
  const [projects] = await Promise.all([request('/api/projects'), ready])
  const allowed = projects.filter(project => project.is_active && project.website_url === location.origin)
  projectSelect.replaceChildren(...allowed.map(project => new Option(project.name, project.tracking_key)))
  if (allowed.length) start.disabled = false
  else {
    projectSelect.add(new Option('No active demo project', ''))
    status.textContent = `Create a project with origin ${location.origin} in the dashboard.`
  }
} catch (error) {
  status.textContent = error.message
}

controls.addEventListener('submit', event => {
  event.preventDefault()
  window.OmniFlow.start({
    trackingKey: projectSelect.value,
    endpoint: '/api/track/events',
    consentGranted: true,
    debug: true,
  })
  status.textContent = 'Tracking is enabled for this demo.'
  start.disabled = true
  projectSelect.disabled = true
  stop.disabled = false
})

stop.addEventListener('click', () => {
  window.OmniFlow.stop()
  status.textContent = 'Tracking is off.'
  start.disabled = false
  projectSelect.disabled = false
  stop.disabled = true
})

document.querySelector('#target').addEventListener('click', () => {
  document.querySelector('#click-count').textContent = `${++count} clicks`
})

const renderRoute = () => {
  document.querySelector('#route-title').textContent = location.pathname === '/demo/details' ? 'Interaction details' : 'Interactions'
}
document.querySelector('#navigate').addEventListener('click', () => {
  history.pushState({}, '', location.pathname === '/demo/details' ? '/demo.html' : '/demo/details')
  renderRoute()
})
window.addEventListener('popstate', renderRoute)
document.querySelector('#top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }))
for (const button of document.querySelectorAll('[data-goal]')) {
  button.addEventListener('click', () => {
    const goal = button.dataset.goal
    document.querySelector('#goal-status').textContent = window.OmniFlow?.trackConversion(goal) ?
      `Queued test goal: ${goal}` : 'Enable tracking to queue a test goal.'
  })
}
renderRoute()
