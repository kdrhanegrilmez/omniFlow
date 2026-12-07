import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  Activity, ArrowDownUp, CalendarDays, ChevronDown, ChevronsUpDown, Code2, Filter,
  Flame, FolderKanban, Globe2, House, Layers3, Menu, MonitorSmartphone, Radio,
  LogOut, MousePointer2, Route as RouteIcon, Settings2, ShieldCheck, Users, X,
} from 'lucide-react'
import { useResource } from './api'
import { calendarDate, deviceLabel, shiftDate, startOfDay } from './format'
import { Empty, LoadState, Logo } from './components'
import { Overview, RealtimePage } from './Overview'
import { Acquisition, Audience, Devices, Engagement, Funnels, Journeys, PagesEvents, RageClicks } from './Reports'
import { Heatmaps } from './Heatmaps'
import { Monitoring } from './Monitoring'
import { Projects, TrackingSDK } from './Projects'
import { AccountPassword, AuthScreen, submitJSON, UserManagement } from './Account'

const groups = [
  ['Çalışma alanı', [['/', 'Genel bakış', House], ['/realtime', 'Canlı trafik', Activity]]],
  ['Analitik', [
    ['/audience', 'Kitle', Users], ['/acquisition', 'Trafik kaynakları', Globe2],
    ['/engagement', 'Etkileşim', MousePointer2], ['/reports', 'Sayfalar ve olaylar', Layers3],
    ['/devices', 'Cihazlar', MonitorSmartphone],
  ]],
  ['Davranış', [
    ['/monitoring', 'Canlı izleme', Radio],
    ['/heatmaps', 'Isı haritaları', Flame], ['/rage-clicks', 'Öfkeli tıklamalar', Activity],
    [null, 'Tepkisiz tıklamalar', MousePointer2], ['/journeys', 'Kullanıcı yolculuğu', RouteIcon], ['/funnels', 'Dönüşüm hunileri', Filter],
  ]],
  ['Ayarlar', [['/projects', 'Projeler', FolderKanban], ['/sdk', 'Takip kurulumu', Code2], ['/settings', 'Ayarlar', Settings2]]],
]
const labels = Object.fromEntries(groups.flatMap(([, links]) => links.filter(([path]) => path).map(([path, label]) => [path, label])))
const dateRoutes = new Set(['/', '/audience', '/acquisition', '/engagement', '/reports', '/devices', '/heatmaps', '/monitoring', '/rage-clicks', '/journeys', '/funnels'])

function Sidebar({ open, close, admin }) {
  return <>
    {open && <button aria-label="Menüyü kapat" className="drawer-overlay" onClick={close} />}
    <aside id="navigation" className={`sidebar ${open ? 'open' : ''}`}>
      <nav aria-label="Ana menü">
        {groups.map(([name, links]) => <div className="nav-group" key={name}>
          <h2>{name}</h2>
          {links.map(([path, label, Icon]) => path ?
            <NavLink end to={path} key={label} onClick={close}><Icon size={17} /><span>{label}</span></NavLink> :
            <span className="nav-planned" key={label}><Icon size={17} /><span>{label}</span><small>Planlandı</small></span>)}
        </div>)}
        {admin && <div className="nav-group">
          <h2>Yönetim</h2>
          <NavLink to="/users" end onClick={close}><ShieldCheck size={17} /><span>Kullanıcılar</span></NavLink>
        </div>}
      </nav>
    </aside>
  </>
}

function DateBar({ preset, onPreset, range, setRange, device, setDevice, compare, setCompare, isOverview, today }) {
  const [filtersOpen, setFiltersOpen] = useState(false)
  return <div className="date-area">
    <div className="toolbar">
      {isOverview && <button className={`button secondary compare ${compare ? 'pressed' : ''}`}
        aria-pressed={compare} onClick={() => setCompare(!compare)}><ArrowDownUp size={14} /> Karşılaştır</button>}
      <button className="button secondary" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
        <Filter size={15} /> {device ? `Cihaz · ${deviceLabel(device)}` : 'Filtrele'}
      </button>
      <label className="select-control date-select">
        <CalendarDays size={16} />
        <select aria-label="Tarih aralığı" value={preset} onChange={event => onPreset(event.target.value)}>
          <option value="1">Bugün</option><option value="7">Son 7 gün</option>
          <option value="30">Son 30 gün</option><option value="custom">Özel aralık</option>
        </select><ChevronDown size={14} aria-hidden="true" />
      </label>
    </div>
    {(preset === 'custom' || filtersOpen) && <div className="filter-panel">
      {preset === 'custom' && <>
        <label>Başlangıç<input type="date" value={range.from} max={range.to} required onChange={event => {
          if (event.target.value) setRange({ ...range, from: event.target.value })
        }} /></label>
        <label>Bitiş<input type="date" value={range.to} min={range.from} max={today} required onChange={event => {
          if (event.target.value) setRange({ ...range, to: event.target.value })
        }} /></label>
      </>}
      {filtersOpen && <label>Cihaz<select value={device} onChange={event => setDevice(event.target.value)}>
        <option value="">Tüm cihazlar</option><option value="desktop">Masaüstü</option><option value="tablet">Tablet</option>
        <option value="mobile">Mobil</option><option value="unknown">Bilinmiyor</option>
      </select></label>}
    </div>}
  </div>
}

function SettingsPage({ zone, setZone, compare, setCompare }) {
  return <section className="card settings-card">
    <label className="setting-row"><span><strong>Rapor saat dilimi</strong><small>Rapor günleri ve grafik saatleri bu ayara göre hesaplanır.</small></span>
      <select value={zone} onChange={event => setZone(event.target.value)}>
        <option value="Europe/Istanbul">Europe/Istanbul</option><option value="UTC">UTC</option>
      </select>
    </label>
    <label className="setting-row"><span><strong>Dönemleri karşılaştır</strong><small>Genel bakışta önceki dönemi göster.</small></span>
      <input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />
    </label>
  </section>
}

export default function App() {
  const [account, setAccount] = useState(undefined)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    fetch('/api/auth/me', { cache: 'no-store' }).then(async response => {
      if (response.status === 401) return null
      if (!response.ok) throw new Error('Oturum durumu yüklenemedi.')
      return response.json()
    }).then(user => { if (current) setAccount(user) }).catch(failure => {
      if (current) setError(failure.message)
    })
    const expired = () => setAccount(null)
    window.addEventListener('omniflow:session-expired', expired)
    return () => { current = false; window.removeEventListener('omniflow:session-expired', expired) }
  }, [attempt])
  const logout = async () => {
    try {
      await submitJSON('/api/auth/logout', 'POST', {})
      setAccount(null)
    } catch (failure) {
      setError(failure.message)
    }
  }
  if (error) return <main className="auth-shell">
    <LoadState resource={{ error, retry: () => { setError(''); setAttempt(value => value + 1) } }} />
  </main>
  if (account === undefined) return <main className="auth-shell"><LoadState resource={{ pending: true }} /></main>
  if (!account || account.must_change_password) return <AuthScreen account={account} done={setAccount} logout={logout} />
  return <Workspace key={account.id} account={account} logout={logout} accountChanged={setAccount} />
}

function Workspace({ account, logout, accountChanged }) {
  const { pathname } = useLocation()
  const [drawer, setDrawer] = useState(false)
  const [projectVersion, setProjectVersion] = useState(0)
  const [selected, setSelected] = useState(() => localStorage.getItem('omniflow:dashboard-project') || '')
  const [preset, setPreset] = useState('7')
  const [device, setDevice] = useState('')
  const [compare, setCompare] = useState(() => localStorage.getItem('omniflow:compare') !== 'false')
  const [zone, setZone] = useState(() => localStorage.getItem('omniflow:zone') === 'UTC' ? 'UTC' : 'Europe/Istanbul')
  const [range, setRange] = useState(null)
  const projects = useResource('/api/projects', { version: projectVersion })
  const items = projects.data ?? []
  const project = items.find(item => item.id === selected) ?? items[0]
  const selectProject = id => {
    localStorage.setItem('omniflow:dashboard-project', id)
    setSelected(id)
  }
  const today = calendarDate(new Date(), zone)
  const currentRange = preset === 'custom' && range ? range : { from: shiftDate(today, -(Number(preset) - 1 || 0)), to: today }
  const after = shiftDate(currentRange.to, 1)
  const validRange = currentRange.from <= currentRange.to && currentRange.to <= today && after <= shiftDate(currentRange.from, 90)
  const filters = { from: startOfDay(currentRange.from, zone), to: startOfDay(after, zone), timezone: zone, device }
  const changeCompare = enabled => {
    setCompare(enabled)
    localStorage.setItem('omniflow:compare', String(enabled))
  }
  const changeZone = next => {
    setZone(next)
    localStorage.setItem('omniflow:zone', next)
  }
  const props = { project, filters, zone, compare }
  const admin = account.role === 'admin'
  const isManagement = ['/projects', '/settings', '/sdk', '/users'].includes(pathname)

  return <>
    <a className="skip-link" href="#main">İçeriğe geç</a>
    <header className="topbar">
      <button className="icon-button menu-toggle" aria-controls="navigation" aria-expanded={drawer}
        aria-label={drawer ? 'Menüyü kapat' : 'Menüyü aç'} onClick={() => setDrawer(!drawer)}>
        {drawer ? <X size={20} /> : <Menu size={20} />}
      </button>
      <Link className="brand" to="/" onClick={() => setDrawer(false)}><Logo /><span>OmniFlow</span></Link>
      <div className="top-divider" />
      <label className="select-control project-select">
        <FolderKanban size={16} aria-hidden="true" />
        <select aria-label="Proje" value={project?.id || ''} onChange={event => selectProject(event.target.value)} disabled={!items.length}>
          {!items.length && <option value="">{projects.pending ? 'Projeler yükleniyor…' : 'Proje seçin'}</option>}
          {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select><ChevronsUpDown size={15} aria-hidden="true" />
      </label>
      <div className="top-actions">
        <span className="top-user" title={admin ? 'Yönetici' : 'Proje sahibi'}>{account.username}</span>
        <Link to="/settings" className="icon-button" aria-label="Ayarlar"><Settings2 size={18} /></Link>
        <button type="button" className="icon-button" onClick={logout} aria-label="Oturumu kapat" title="Oturumu kapat"><LogOut size={18} /></button>
      </div>
    </header>
    <Sidebar open={drawer} close={() => setDrawer(false)} admin={admin} />
    <main id="main" className="main" tabIndex="-1">
      <div className="page-head">
        <div><h1>{pathname === '/users' && admin ? 'Kullanıcı yönetimi' : labels[pathname] || 'Genel bakış'}</h1>
          <p>{project ? <><span>{project.name}</span><span aria-hidden="true"> · </span>Web sitesi analitiği</> : 'Web sitesi analitiği'}</p>
        </div>
        {dateRoutes.has(pathname) && <DateBar preset={preset} onPreset={next => {
          if (next === 'custom') setRange(currentRange)
          setPreset(next)
        }} range={currentRange} setRange={setRange} today={today} device={device} setDevice={setDevice}
          compare={compare} setCompare={changeCompare} isOverview={pathname === '/'} />}
      </div>
      {projects.pending && !isManagement ? <LoadState resource={projects} /> :
        projects.error && pathname !== '/settings' ? <LoadState resource={projects} /> :
        !project && !isManagement ? <Empty title={admin ? 'İlk projenizi ekleyin' : 'Atanmış projeniz yok'}>
          {admin ? <Link className="text-link" to="/projects">Proje ekle</Link> : 'Proje erişimi için yöneticinizle iletişime geçin.'}
        </Empty> :
        !validRange && dateRoutes.has(pathname) ? <Empty title="Geçerli bir tarih aralığı seçin">
          En fazla 90 günlük bir tarih aralığı seçin.
        </Empty> :
        <Routes>
          <Route index element={<Overview {...props} />} />
          <Route path="realtime" element={<RealtimePage {...props} />} />
          <Route path="audience" element={<Audience {...props} />} />
          <Route path="acquisition" element={<Acquisition {...props} />} />
          <Route path="engagement" element={<Engagement {...props} />} />
          <Route path="reports" element={<PagesEvents {...props} />} />
          <Route path="devices" element={<Devices {...props} />} />
          <Route path="heatmaps" element={<Heatmaps key={project?.id} {...props} />} />
          <Route path="monitoring" element={<Monitoring key={project?.id} {...props} />} />
          <Route path="rage-clicks" element={<RageClicks {...props} />} />
          <Route path="journeys" element={<Journeys {...props} />} />
          <Route path="funnels" element={<Funnels {...props} />} />
          <Route path="projects" element={<Projects items={items} project={project} pending={projects.pending} onSelect={selectProject} admin={admin}
            onChange={item => { selectProject(item.id); setProjectVersion(value => value + 1) }} />} />
          <Route path="sdk" element={<TrackingSDK project={project} />} />
          <Route path="settings" element={<div className="sdk-stack">
            <SettingsPage zone={zone} setZone={changeZone} compare={compare} setCompare={changeCompare} />
            <AccountPassword account={account} done={accountChanged} />
          </div>} />
          <Route path="users" element={admin ? <UserManagement projects={items} /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>}
    </main>
  </>
}
